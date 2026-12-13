import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { environment } from '../../environments/environment';
import { I18n } from '../core/i18n/i18n';
import { isExtraId } from '../core/track';

/** How far below the viewport a thumbnail starts loading. */
const thumbnailMargin = '200px 0px';

/**
 * Cover candidates in order: the URL older API versions send, then the Worker route that resolves
 * the cover on demand (decision T-4). Each candidate is tried once; after the last, the fallback.
 */
export function coverSources(
  src: string | undefined,
  date: string | undefined,
  resolver: boolean,
  extraId?: string,
): readonly string[] {
  const sources = src ? [src] : [];
  if (!resolver || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return sources;
  // A special edition has its own route: `/covers/:date` only ever resolves the daily edition.
  if (extraId === undefined) sources.push(`/covers/${date}`);
  else if (isExtraId(extraId)) sources.push(`/covers/extras/${date}/${extraId}`);
  return sources;
}

/** Whether covers may be resolved through the Worker; off where no Worker serves the app. */
export const COVER_RESOLVER = new InjectionToken<boolean>('COVER_RESOLVER', {
  factory: () => environment.coverResolver,
});

@Component({
  selector: 'app-album-cover',
  host: {
    '[class.edition-cover]': 'editionLabel() !== undefined',
    '[class.thumbnail]': 'thumbnail()',
    '[attr.aria-hidden]': 'thumbnail() ? "true" : null',
  },
  template: `@let text = i18n.t().cover;
    @if (!visible()) {
      <span class="thumbnail-placeholder"><span></span></span>
    } @else if (current(); as source) {
      <img
        [src]="source"
        [alt]="thumbnail() ? '' : text.alt(album())"
        [loading]="priority() ? 'eager' : 'lazy'"
        [attr.fetchpriority]="priority() ? 'high' : 'auto'"
        width="640"
        height="640"
        (error)="markFailed()"
      />
    } @else if (thumbnail()) {
      <span class="thumbnail-placeholder"><span></span></span>
    } @else if (editionLabel(); as label) {
      <div class="edition-sleeve" role="img" [attr.aria-label]="text.unavailable">
        <span>daywave</span>
        <strong class="cover-number">{{ label }}</strong>
        <strong class="cover-album" dir="auto">{{ album() }}</strong>
        <span>{{ text.unavailable }}</span>
      </div>
    } @else {
      <span class="fallback" role="img" [attr.aria-label]="text.unavailableFor(album())"
        ><span aria-hidden="true">♪</span></span
      >
    }`,
  styles: `
    :host {
      display: block;
      aspect-ratio: 1;
      overflow: hidden;
      background: var(--surface);
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    :host(.edition-cover:has(img)) {
      /* Outside the image: nothing is drawn over the artwork. */
      outline: 1px solid var(--rule);
      outline-offset: 0;
    }
    :host(.edition-cover) img {
      object-fit: contain;
    }
    :host(.thumbnail) img {
      object-fit: contain;
    }
    .thumbnail-placeholder {
      display: grid;
      place-items: center;
      height: 100%;
      background: var(--hover-surface);
      color: var(--accent);
    }
    .thumbnail-placeholder span {
      width: 0.48rem;
      aspect-ratio: 1;
      border: 1px solid currentColor;
      border-radius: 50%;
    }
    .fallback {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      color: var(--muted);
      font-size: 3rem;
    }
    .edition-sleeve {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.5rem;
      height: 100%;
      border: 1px solid var(--rule);
      border-radius: inherit;
      padding: clamp(0.8rem, 3vw, 1.85rem);
      background: var(--hover-surface);
      color: var(--muted);
      font-size: 0.875rem;
    }
    .cover-number {
      padding-block: 0.5rem;
      border-block: 1px solid var(--control-border);
      color: var(--edition-accent);
      font: 520 clamp(2.35rem, 7vw, 5.5rem) / 0.95 var(--font-display);
      letter-spacing: -0.04em;
    }
    .cover-album {
      color: var(--foreground);
      font: 600 clamp(0.95rem, 2vw, 1.32rem) / 1.12 var(--font-body);
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    @media (width >= 46rem) {
      .edition-sleeve {
        padding: 1.5rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlbumCover {
  protected readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Cover URL sent by older API versions. */
  readonly src = input.required<string | undefined>();
  /** Edition date, to resolve the cover through the Worker when there is no `src`. */
  readonly date = input<string>();
  /** Identifier of a special edition on `date`; without it the cover is the daily edition's. */
  readonly extraId = input<string>();
  readonly album = input.required<string>();
  readonly priority = input(false);
  readonly thumbnail = input(false);
  readonly editionLabel = input<string>();
  private readonly resolver = inject(COVER_RESOLVER);
  private readonly sources = computed(
    () => coverSources(this.src(), this.date(), this.resolver, this.extraId()),
    {
      equal: (a, b) => a.length === b.length && a.every((source, index) => source === b[index]),
    },
  );
  /** Restarts from the first candidate whenever the candidates change. */
  private readonly attempt = linkedSignal({ source: this.sources, computation: () => 0 });
  protected readonly current = computed(() => this.sources()[this.attempt()]);
  private readonly inView = signal(!this.canDefer());
  /** Thumbnails wait until they are near the viewport, so the history never asks for every cover. */
  protected readonly visible = computed(() => !this.thumbnail() || this.inView());

  constructor() {
    if (this.inView()) return;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (!this.thumbnail()) {
        this.inView.set(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            this.inView.set(true);
            observer.disconnect();
          }
        },
        { rootMargin: thumbnailMargin },
      );
      observer.observe(this.host.nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected markFailed(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  private canDefer(): boolean {
    return typeof IntersectionObserver === 'function';
  }
}
