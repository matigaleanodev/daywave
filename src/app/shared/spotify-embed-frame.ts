import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { SongPlayback, watchPlayback } from './spotify-playback';
import { SpotifyPlayers, type SpotifyEmbedController } from './spotify-players';

const readyTimeout = 20_000;

export type SpotifyEmbedState = 'loading' | 'ready' | 'error';

/** Spotify's official embed, created through its iFrame API inside a reserved box. */
@Component({
  selector: 'app-spotify-embed-frame',
  template: `
    @let text = i18n.t();
    <div class="frame" [hidden]="state() === 'error'" [style.height.px]="height()">
      <div #slot></div>
    </div>
    @if (state() === 'error') {
      <p class="player-error" role="alert">
        {{ text.player.error }}
        @if (url()) {
          <a
            class="edition-link underline underline-offset-[.2em]"
            [href]="url()"
            target="_blank"
            rel="noopener noreferrer"
            >{{ text.player.listenOnSpotify
            }}<span class="sr-only"> {{ text.common.newTab }}</span></a
          >
        }
      </p>
    }
    <p class="player-note">
      {{ text.player.cookies }}
      <a
        class="underline underline-offset-[.2em]"
        [routerLink]="i18n.language() === 'es' ? '/privacidad' : '/privacy'"
        target="_blank"
        >{{ text.player.privacy }}<span class="sr-only"> {{ text.common.newTab }}</span></a
      >
    </p>
  `,
  styles: `
    :host {
      display: block;
      padding-block-start: 0.25rem;
    }
    .frame {
      overflow: hidden;
      border-radius: 12px;
      background: var(--surface);
    }
    .frame[hidden] {
      display: none;
    }
    .frame ::ng-deep iframe {
      display: block;
      border: 0;
    }
    .player-note,
    .player-error {
      margin: 0.5rem 0 0;
      line-height: 1.4;
    }
    .player-note {
      color: var(--muted);
      font-size: 0.875rem;
    }
    .player-note a {
      color: inherit;
    }
    .player-error {
      color: var(--error);
      font-size: 0.9375rem;
      font-weight: 650;
    }
  `,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpotifyEmbedFrame {
  protected readonly i18n = inject(I18n);
  private readonly players = inject(SpotifyPlayers);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly uri = input.required<string>();
  readonly label = input.required<string>();
  readonly url = input.required<string>();
  readonly height = input.required<number>();
  readonly stateChange = output<SpotifyEmbedState>();
  protected readonly state = signal<SpotifyEmbedState>('loading');
  private readonly slot = viewChild.required<ElementRef<HTMLElement>>('slot');
  private controller: SpotifyEmbedController | null = null;
  /** Only present around the edition's song: other players have no record to move. */
  private readonly playback = inject(SongPlayback, { optional: true });
  private stopWatching: (() => void) | undefined;
  private destroyed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.timer);
      this.releaseController();
    });
    afterNextRender(() => void this.start());
  }

  private async start(): Promise<void> {
    let controller: SpotifyEmbedController;
    try {
      controller = await this.players.create(this.slot().nativeElement, this.uri(), this.height());
    } catch {
      if (!this.destroyed) this.setState('error');
      return;
    }
    if (this.destroyed) {
      this.players.release(controller);
      return;
    }
    this.controller = controller;
    const frame = this.host.nativeElement.querySelector('iframe');
    frame?.setAttribute('title', this.label());
    const playback = this.playback;
    if (frame && playback) {
      this.stopWatching = watchPlayback(frame, this.uri(), (value) => playback.playing.set(value));
    }
    this.timer = setTimeout(() => {
      this.releaseController();
      this.setState('error');
    }, readyTimeout);
    controller.addListener('ready', () => {
      if (this.controller !== controller) return;
      clearTimeout(this.timer);
      this.setState('ready');
    });
  }

  private setState(state: SpotifyEmbedState): void {
    this.state.set(state);
    this.stateChange.emit(state);
  }

  private releaseController(): void {
    this.stopWatching?.();
    this.stopWatching = undefined;
    if (!this.controller) return;
    this.players.release(this.controller);
    this.controller = null;
  }
}
