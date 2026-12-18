import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VinylRecord } from './vinyl-record';

/**
 * The edition's cover as a sleeve (projected, with the `edition-jacket` class) and its record
 * peeking out to the right. The record is decoration: it turns while `playing` and is not a control.
 */
@Component({
  selector: 'app-record-sleeve',
  imports: [VinylRecord],
  host: { '[class.playing]': 'playing()' },
  template: `<span class="record" aria-hidden="true">
      <app-vinyl-record [label]="label()" [number]="number()" />
    </span>
    <ng-content />`,
  styles: `
    .record {
      position: absolute;
      top: 3%;
      right: calc(-1 * var(--bleed));
      height: 94%;
      aspect-ratio: 1;
      /* Clips the turning square so it never adds horizontal scroll. */
      border-radius: 50%;
      overflow: clip;
      /* On the dark page the black body is close to the background: a lino hairline gives it an edge. */
      box-shadow: 0 0 0 1px var(--brand-edge);
      /* At rest it sits fully out of the sleeve, so its lettering and marino label keep their presence. */
      translate: 0 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .record {
        /* Leaves the sleeve as the actions arrive and lands with the last line of the note. */
        animation: slide-out var(--motion-record) var(--motion-ease) 250ms backwards;
        transition: translate var(--motion-draw) var(--motion-ease);
      }
      :host(.playing) .record {
        translate: 0 0;
      }
      /* 33⅓ rpm. Pausing keeps the angle. */
      app-vinyl-record {
        animation: spin 1.8s linear infinite paused;
      }
      :host(.playing) app-vinyl-record {
        animation-play-state: running;
      }
    }
    @keyframes slide-out {
      from {
        translate: -22% 0;
      }
    }
    @keyframes spin {
      to {
        rotate: 360deg;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordSleeve {
  readonly label = input.required<string>();
  readonly number = input.required<string>();
  readonly playing = input(false);
}
