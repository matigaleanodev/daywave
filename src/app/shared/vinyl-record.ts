import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let instances = 0;

/**
 * Decorative vinyl with the geometry of the brand mark. The lettering on the rim and label makes
 * rotation visible, which concentric grooves alone would not.
 */
@Component({
  selector: 'app-vinyl-record',
  host: { 'aria-hidden': 'true' },
  template: `<svg viewBox="4 4 112 112" focusable="false">
    <defs>
      <linearGradient [attr.id]="id + '-sheen'" x1="0" x2="1">
        <stop offset="0" stop-color="#fff" stop-opacity="0" />
        <stop offset="1" stop-color="#fff" stop-opacity=".07" />
      </linearGradient>
      <path [attr.id]="id + '-rim'" d="M60 8.5a51.5 51.5 0 1 1-.01 0" />
      <path [attr.id]="id + '-label'" d="M60 45a15 15 0 1 1-.01 0" />
    </defs>
    <circle class="body" cx="60" cy="60" r="56" />
    <g class="grooves">
      @for (radius of grooves; track radius) {
        <circle cx="60" cy="60" [attr.r]="radius" />
      }
    </g>
    <path d="M60 4a56 56 0 0 1 48 27L60 60z" [attr.fill]="'url(#' + id + '-sheen)'" />
    <g class="glints">
      <path d="M60 13.5a46.5 46.5 0 0 1 35.6 16.6" />
      <path d="M60 106.5a46.5 46.5 0 0 1-35.6-16.6" />
    </g>
    <text class="rim">
      <textPath [attr.href]="'#' + id + '-rim'">DAYWAVE · ONE DAY. ONE SONG. ONE WORLD. ·</textPath>
    </text>
    <circle class="label" cx="60" cy="60" r="22" />
    <text class="label-text">
      <!-- Fitted to one turn (2π·15), or the end of a long date would fall off the circle. -->
      <textPath [attr.href]="'#' + id + '-label'" textLength="93" lengthAdjust="spacingAndGlyphs">
        {{ label() }}
      </textPath>
    </text>
    <text class="number" x="60" y="56" text-anchor="middle">{{ number() }}</text>
    <circle class="body" cx="60" cy="60" r="3.5" />
  </svg>`,
  styles: `
    :host {
      display: block;
      aspect-ratio: 1;
      pointer-events: none;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    .body {
      fill: var(--brand-record);
    }
    .grooves {
      fill: none;
      stroke: var(--brand-groove);
      stroke-width: 0.7;
    }
    .glints {
      fill: none;
      stroke: #fff;
      stroke-linecap: round;
      stroke-opacity: 0.22;
      stroke-width: 2.4;
    }
    text {
      font-family: var(--font-body);
      font-weight: 700;
    }
    .rim {
      fill: var(--brand-ring);
      font-size: 3.6px;
      letter-spacing: 1.1px;
    }
    /* The label is marino with a thin ámbar ring; the lettering is lino and the number ámbar. */
    .label {
      fill: var(--brand-label);
      stroke: var(--brand-ring);
      stroke-width: 0.9;
    }
    .label-text {
      fill: var(--brand-paper);
      font-size: 4px;
      letter-spacing: 0.55px;
    }
    .number {
      fill: var(--brand-ring);
      font-family: var(--font-display);
      font-size: 7.5px;
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VinylRecord {
  readonly label = input.required<string>();
  readonly number = input.required<string>();
  protected readonly id = `vinyl-${++instances}`;
  protected readonly grooves = [49, 44, 39, 34, 29];
}
