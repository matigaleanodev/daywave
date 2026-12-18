import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { VinylRecord } from './vinyl-record';

/** Prelaunch artwork: the Daywave sleeve of edition 001 with its record, which rolls out and settles. */
@Component({
  selector: 'app-launch-art',
  imports: [VinylRecord],
  host: { 'aria-hidden': 'true' },
  template: `<span class="folio">001</span>
    <span class="sleeve"><span class="wordmark">daywave</span></span>
    <span class="record">
      <app-vinyl-record [label]="i18n.t().edition.launchSleeve" number="001" />
    </span>`,
  styles: `
    :host {
      display: grid;
      position: relative;
      width: min(100%, 24rem);
      margin-top: 2rem;
    }
    .folio,
    .sleeve {
      grid-area: 1 / 1;
    }
    .sleeve {
      z-index: 2;
      display: grid;
      place-items: end start;
      width: 70%;
      aspect-ratio: 1;
      padding: 1.1rem;
      background: var(--sleeve-bg);
      color: var(--sleeve-fg);
      border: 1px solid var(--sleeve-bg);
      border-radius: var(--art-radius);
    }
    .wordmark {
      font: 600 1.7rem/1 var(--font-body);
      letter-spacing: -0.02em;
    }
    .folio {
      z-index: 3;
      align-self: start;
      justify-self: start;
      margin: 1.4rem 0 0 1.1rem;
      color: var(--sleeve-folio);
      font: 520 clamp(3.5rem, 15vw, 5.75rem) / 0.78 var(--font-display);
      letter-spacing: -0.045em;
    }
    .record {
      position: absolute;
      z-index: 1;
      top: 2%;
      right: 0;
      width: 66%;
      /* Clips the rotation so the record never adds horizontal scroll while it rolls. */
      border-radius: 50%;
      overflow: clip;
      box-shadow: 0 0 0 1px var(--brand-edge);
    }
    @media (width >= 46rem) {
      :host {
        position: absolute;
        top: 50%;
        right: 0;
        /* The share cap keeps the sleeve clear of the title on narrow two-column widths. */
        width: min(24rem, 40%);
        margin: 0;
        translate: 0 -50%;
      }
    }
    /* Only decoration moves: the text is readable from the first paint. */
    @media (prefers-reduced-motion: no-preference) {
      /* The sleeve settles with its folio, then the record rolls out of it. The host already uses
         translate to center itself, so its entrance goes through transform. */
      :host {
        animation: settle var(--motion-enter) var(--motion-ease) backwards;
      }
      .folio {
        animation: rise var(--motion-enter) var(--motion-ease) backwards;
      }
      .record {
        animation: slide-out 1200ms 250ms var(--motion-ease) backwards;
      }
      /* Rolls out, drifts to a stop and stays still: automatic motion ends 5 s after the page
         appears (WCAG 2.2.2), with no control needed. 250 + 1200 + 3000 = 4450 ms, leaving margin for a late start. */
      app-vinyl-record {
        animation:
          roll 1200ms 250ms var(--motion-ease) backwards,
          turn 3000ms 1450ms ease-out forwards;
      }
    }
    @keyframes settle {
      from {
        transform: translateY(0.75rem);
      }
    }
    @keyframes rise {
      from {
        translate: 0 0.12em;
      }
    }
    @keyframes slide-out {
      from {
        translate: -36% 0;
      }
    }
    @keyframes roll {
      from {
        rotate: -120deg;
      }
    }
    @keyframes turn {
      to {
        rotate: 50deg;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LaunchArt {
  protected readonly i18n = inject(I18n);
}
