import type { ElementRef } from '@angular/core';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import type { Observable, Subscription } from 'rxjs';
import { SpotifyEmbedFrame, type SpotifyEmbedState } from './spotify-embed-frame';
import { isSpotifyUri } from './spotify-players';
import { I18n } from '../core/i18n/i18n';

let nextId = 0;

/** Where the player's URI comes from: fixed (a playlist) or resolved when it opens (an edition). */
interface PlayerSource {
  readonly uri: string | undefined;
  readonly load: (() => Observable<string>) | undefined;
}

type Lookup = 'idle' | 'loading' | 'retrying' | 'unavailable';

/**
 * "Escuchar acá": opens Spotify's official embed on demand. Nothing is requested from Spotify
 * until the visitor opens it, and closing it or leaving the page destroys the player. An edition's
 * URI is resolved only then and kept in this view's memory until the player closes.
 */
@Component({
  selector: 'app-spotify-listen',
  host: { class: 'contents' },
  template: `
    @let text = i18n.t().player;
    @if (valid()) {
      <button
        #toggleButton
        [class]="appearance() === 'button' ? 'listen-here' : 'listen-link edition-link'"
        type="button"
        [attr.aria-label]="(open() ? text.hide : text.listenHere) + ': ' + subject()"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="panelId"
        (click)="toggle()"
      >
        @if (appearance() === 'button') {
          <svg
            class="size-[1.125rem] shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            @if (open()) {
              <path d="m6 15 6-6 6 6" />
            } @else {
              <path d="M8 5.5v13l10-6.5z" />
            }
          </svg>
        }
        {{ open() ? text.hide : text.listenHere }}
      </button>
      <p class="sr-only" role="status">{{ announcement() }}</p>
      <div class="listen-panel" [id]="panelId" [hidden]="!open()">
        @if (open()) {
          @if (playerUri(); as playing) {
            <app-spotify-embed-frame
              [uri]="playing"
              [label]="text.frame(subject())"
              [height]="height()"
              [url]="url()"
              (stateChange)="state.set($event)"
            />
          } @else if (lookup() === 'unavailable' || lookup() === 'retrying') {
            <div class="player-unavailable">
              <p role="alert">{{ text.unavailable }}</p>
              <button
                class="edition-action"
                type="button"
                [attr.aria-disabled]="lookup() === 'retrying' ? 'true' : null"
                (click)="retry()"
              >
                {{ lookup() === 'retrying' ? i18n.t().common.retrying : i18n.t().common.retry }}
              </button>
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    .listen-here {
      max-width: 100%;
      text-align: center;
      display: inline-flex;
      min-height: 3rem;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 1.25rem;
      border: 1.5px solid var(--accent);
      border-radius: var(--control-radius);
      background: transparent;
      color: var(--accent);
      font: inherit;
      font-size: 0.9375rem;
      font-weight: 650;
      letter-spacing: 0.06em;
      line-height: 1.25;
      text-transform: uppercase;
      cursor: pointer;
    }
    /* Ámbar is the hover fill, with marino text, like the primary action. */
    .listen-here:hover,
    .listen-here:active {
      border-color: var(--primary-hover);
      background: var(--primary-hover);
      color: var(--on-primary-hover);
    }
    .listen-link {
      display: inline-flex;
      min-height: 2.75rem;
      align-items: center;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 0.2em;
      cursor: pointer;
    }
    @media (prefers-reduced-motion: no-preference) {
      .listen-here {
        transition:
          background-color 150ms ease-out,
          color 150ms ease-out;
      }
      .listen-here svg {
        transition: scale var(--motion-quick) ease-out;
      }
      .listen-here:focus-visible svg {
        scale: 1.15;
      }
      .listen-here:active,
      .listen-link:active {
        translate: 0 1px;
      }
    }
    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      .listen-here:hover svg {
        scale: 1.15;
      }
    }
    @media (forced-colors: active) {
      .listen-here {
        border-color: ButtonText;
      }
    }
    .listen-panel {
      flex-basis: 100%;
      width: 100%;
      min-width: 0;
    }
    .listen-panel:not([hidden]) {
      display: block;
    }
    .player-unavailable p {
      margin: 0.5rem 0 0.75rem;
      color: var(--error);
      font-size: 0.9375rem;
      font-weight: 650;
      line-height: 1.4;
    }
    .listen-link ~ .listen-panel {
      max-width: 40rem;
      margin-block-end: 0.75rem;
    }
  `,
  imports: [SpotifyEmbedFrame],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpotifyListen {
  /** Spotify URI: spotify:track:ID or spotify:playlist:ID. Any other value hides the control. */
  readonly uri = input<string>();
  /**
   * Resolves the URI when the player opens, for editions whose playback is not kept anywhere. It
   * is called again after closing and reopening; a failure keeps a retry next to the content.
   */
  readonly load = input<() => Observable<string>>();
  /** What is played, for accessible names: "Slide Away, de Oasis". */
  readonly subject = input.required<string>();
  /** Page that stays available when the player cannot load; empty, the error shows no link. */
  readonly url = input.required<string>();
  readonly height = input<152 | 352>(152);
  readonly appearance = input<'button' | 'link'>('button');
  protected readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  protected readonly panelId = `spotify-player-${nextId++}`;
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');
  private readonly source = computed((): PlayerSource => ({ uri: this.uri(), load: this.load() }), {
    equal: (a, b) => a.uri === b.uri && a.load === b.load,
  });
  protected readonly valid = computed(() => {
    const { uri, load } = this.source();
    return uri !== undefined ? isSpotifyUri(uri) : load !== undefined;
  });
  /** Closes again when the edition changes, so a reused view never keeps the previous song. */
  protected readonly open = linkedSignal({ source: this.source, computation: () => false });
  /** The resolved URI, only while the player is open and only for the current edition. */
  private readonly resolved = linkedSignal<PlayerSource, string | null>({
    source: this.source,
    computation: () => null,
  });
  protected readonly lookup = linkedSignal<PlayerSource, Lookup>({
    source: this.source,
    computation: () => 'idle',
  });
  protected readonly playerUri = computed(() => {
    const uri = this.uri() ?? this.resolved();
    return uri && isSpotifyUri(uri) ? uri : null;
  });
  protected readonly state = signal<SpotifyEmbedState | null>(null);
  protected readonly announcement = computed(() => {
    if (!this.open()) return '';
    const lookup = this.lookup();
    if (lookup === 'unavailable') return '';
    const state = this.state();
    const text = this.i18n.t().player;
    return state === 'ready' ? text.ready : state === 'error' ? '' : text.loading;
  });
  private request: Subscription | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  protected toggle(): void {
    this.state.set(null);
    const opening = !this.open();
    this.open.set(opening);
    if (opening) {
      if (!this.playerUri()) this.resolve('loading');
      return;
    }
    // Closing discards what was resolved: reopening asks again.
    this.request?.unsubscribe();
    this.resolved.set(null);
    this.lookup.set('idle');
  }

  protected retry(): void {
    if (this.lookup() === 'unavailable') this.resolve('retrying');
  }

  private resolve(lookup: 'loading' | 'retrying'): void {
    const source = this.source();
    const load = source.load;
    if (!load) return;
    this.request?.unsubscribe();
    this.lookup.set(lookup);
    const current = () => this.source() === source && this.open();
    this.request = load().subscribe({
      next: (uri) => {
        if (!current()) return;
        if (!isSpotifyUri(uri)) {
          this.lookup.set('unavailable');
          return;
        }
        this.resolved.set(uri);
        this.lookup.set('idle');
        // The retry button goes away with the error: focus stays on the player's own control.
        if (lookup === 'retrying') {
          afterNextRender(
            { write: () => this.toggleButton()?.nativeElement.focus() },
            { injector: this.injector },
          );
        }
      },
      error: () => {
        if (current()) this.lookup.set('unavailable');
      },
    });
  }
}
