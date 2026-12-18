import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { SpotifyEmbedFrame, type SpotifyEmbedState } from './spotify-embed-frame';
import { isSpotifyUri } from './spotify-players';
import { I18n } from '../core/i18n/i18n';

let nextId = 0;

/**
 * "Escuchar acá": opens Spotify's official embed on demand. Nothing is requested from Spotify
 * until the visitor opens it, and closing it or leaving the page destroys the player.
 */
@Component({
  selector: 'app-spotify-listen',
  host: { class: 'contents' },
  template: `
    @let text = i18n.t().player;
    @if (valid()) {
      <button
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
          <app-spotify-embed-frame
            [uri]="uri()"
            [label]="text.frame(subject())"
            [height]="height()"
            [url]="url()"
            (stateChange)="state.set($event)"
          />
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
  readonly uri = input.required<string>();
  /** What is played, for accessible names: "Slide Away, de Oasis". */
  readonly subject = input.required<string>();
  /** Spotify page that stays available when the player cannot load. */
  readonly url = input.required<string>();
  readonly height = input<152 | 352>(152);
  readonly appearance = input<'button' | 'link'>('button');
  protected readonly i18n = inject(I18n);
  protected readonly panelId = `spotify-player-${nextId++}`;
  protected readonly valid = computed(() => isSpotifyUri(this.uri()));
  /** Closes again when the edition changes, so a reused view never keeps the previous song. */
  protected readonly open = linkedSignal({ source: this.uri, computation: () => false });
  protected readonly state = signal<SpotifyEmbedState | null>(null);
  protected readonly announcement = computed(() => {
    if (!this.open()) return '';
    const state = this.state();
    const text = this.i18n.t().player;
    return state === 'ready' ? text.ready : state === 'error' ? '' : text.loading;
  });

  protected toggle(): void {
    this.state.set(null);
    this.open.set(!this.open());
  }
}
