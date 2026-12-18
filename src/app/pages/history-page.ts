import { NgTemplateOutlet, ViewportScroller } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationStart, Router, RouterLink, Scroll } from '@angular/router';
import type { Observable } from 'rxjs';
import {
  EMPTY,
  exhaustMap,
  expand,
  filter,
  reduce,
  scan,
  startWith,
  Subject,
  switchMap,
  take,
} from 'rxjs';
import { environment } from '../../environments/environment';
import { HistoryReturn, type HistoryState } from '../core/history-return';
import { I18n } from '../core/i18n/i18n';
import { type LoadState, loadState } from '../core/load-state';
import { TracksApi } from '../core/tracks-api';
import { AlbumCover } from '../shared/album-cover';
import { SpotifyAttribution } from '../shared/spotify-attribution';
import { SpotifyListen } from '../shared/spotify-listen';
import { type Extra, extraPath, type Track } from '../core/track';

type DailyState = Omit<HistoryState, 'extras'>;

const initialState: DailyState = {
  status: 'loading',
  tracks: [],
  nextCursor: null,
  addedCount: null,
};

const editionStart = Date.UTC(2027, 0, 1);
const millisecondsPerDay = 86_400_000;

/** Special editions are few: the page reads them all, in pages of 100, up to this many pages. */
const maxExtraPages = 20;

/** One row of the history: a daily edition or a special one, which carries no number. */
export interface HistoryRow {
  readonly kind: 'daily' | 'extra';
  /** Path below the language prefix; also identifies the row. */
  readonly path: string;
  readonly anchor: string;
  readonly date: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly coverUrl?: string;
  readonly extraId?: string;
  readonly publishAt?: string;
}

const dailyRow = (track: Track): HistoryRow => ({
  kind: 'daily',
  path: '/tracks/' + track.date,
  anchor: 'date-' + track.date,
  date: track.date,
  title: track.title,
  artist: track.artist,
  album: track.album,
  coverUrl: track.coverUrl,
});

const extraRow = (extra: Extra): HistoryRow => ({
  kind: 'extra',
  path: extraPath(extra),
  anchor: 'extra-' + extra.date + '-' + extra.id,
  date: extra.date,
  title: extra.title,
  artist: extra.artist,
  album: extra.album,
  coverUrl: extra.coverUrl,
  extraId: extra.id,
  publishAt: extra.publishAt,
});

/**
 * Newest first, like the history. Within a date the daily edition comes first in time (the
 * playlist adds special editions after it), so in this reverse order the special editions of that
 * date go above it, the latest first.
 */
export function compareRows(a: HistoryRow, b: HistoryRow): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.kind !== b.kind) return a.kind === 'extra' ? -1 : 1;
  const [x, y] = [a.publishAt ?? '', b.publishAt ?? ''];
  if (x !== y) return Date.parse(x) < Date.parse(y) ? 1 : -1;
  return a.path < b.path ? 1 : a.path > b.path ? -1 : 0;
}

/**
 * Interleaves the special editions with the loaded daily ones. A special edition older than the
 * oldest daily edition loaded waits for the next page, so rows never appear above older ones
 * that are still to come.
 */
export function historyRows(
  daily: Pick<DailyState, 'status' | 'tracks' | 'nextCursor'>,
  extras: LoadState<readonly Extra[]>,
): HistoryRow[] {
  const loaded = daily.tracks.length > 0 || daily.status === 'ready';
  const oldest = daily.tracks.at(-1)?.date;
  const pending = loaded && extras.status === 'ready' ? extras.data : [];
  const shown = pending.filter(
    (extra) => daily.nextCursor === null || (oldest !== undefined && extra.date >= oldest),
  );
  // The daily editions keep the order the API gives them; each special edition goes right above
  // the first daily edition of its date or an earlier one.
  const queue = shown.map(extraRow).sort(compareRows);
  const rows: HistoryRow[] = [];
  for (const row of daily.tracks.map(dailyRow)) {
    while (queue.length && queue[0]!.date >= row.date) rows.push(queue.shift()!);
    rows.push(row);
  }
  return [...rows, ...queue];
}

function publicPlaylists(config: Readonly<Record<string, string>>, players: readonly string[]) {
  return Object.entries(config)
    .flatMap(([year, value]) => {
      if (!/^\d{4}$/.test(year) || Number(year) < 2027 || !URL.canParse(value)) return [];
      const url = new URL(value);
      if (
        url.origin !== 'https://open.spotify.com' ||
        url.username ||
        url.password ||
        !/^\/playlist\/[A-Za-z0-9]{22}\/?$/.test(url.pathname)
      ) {
        return [];
      }
      const id = url.pathname.split('/')[2]!;
      // An empty playlist renders as a disabled black player, and no schedule guarantees a
      // successful sync. The operator lists the year once the playlist shows its songs.
      const listenable = players.includes(year);
      return [{ year, id, href: url.origin + url.pathname, listenable }];
    })
    .sort((a, b) => Number(b.year) - Number(a.year));
}

@Component({
  selector: 'app-history-page',
  imports: [RouterLink, AlbumCover, NgTemplateOutlet, SpotifyAttribution, SpotifyListen],
  templateUrl: './history-page.html',
  styleUrl: './history-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryPage {
  private readonly api = inject(TracksApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly playlistHeading = viewChild<ElementRef<HTMLHeadingElement>>('playlistHeading');
  private readonly pageStatus = viewChild<ElementRef<HTMLParagraphElement>>('pageStatus');
  private readonly pageButton = viewChild<ElementRef<HTMLButtonElement>>('pageButton');
  private readonly retryButton = viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private readonly retrying = signal(false);
  protected readonly retryingInitial = this.retrying.asReadonly();
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly scroller = inject(ViewportScroller);
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly historyReturn = inject(HistoryReturn);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly origin = this.historyReturn.restore();
  private readonly initial: DailyState = this.origin?.state ?? initialState;
  private readonly requests = new Subject<string | null>();
  private readonly extraRequests = new Subject<void>();
  private readonly restoredExtras =
    this.origin?.state.extras.status === 'ready' ? this.origin.state.extras : undefined;
  protected readonly extras = toSignal(
    this.extraRequests.pipe(
      (requests) => (this.restoredExtras ? requests : requests.pipe(startWith(undefined))),
      switchMap(() => loadState(this.allExtras())),
    ),
    { initialValue: this.restoredExtras ?? ({ status: 'loading' } as const) },
  );
  protected readonly fixtures = environment.fixtures;
  protected readonly playlists = environment.fixtures
    ? []
    : publicPlaylists(environment.spotifyPlaylists, environment.spotifyPlaylistPlayers);
  private readonly queryParams = toSignal(this.route.queryParams, { requireSync: true });
  protected readonly playlistHref = computed(() =>
    this.router.serializeUrl(
      this.router.createUrlTree([this.i18n.link('/history')], {
        queryParams: this.queryParams(),
        fragment: 'playlists',
      }),
    ),
  );
  private readonly fragment = toSignal(this.route.fragment, { requireSync: true });
  protected readonly state = toSignal(
    this.requests.pipe(
      (requests) => (this.origin ? requests : requests.pipe(startWith(null))),
      exhaustMap((cursor) => loadState(this.api.history(cursor))),
      scan((state: DailyState, result): DailyState => {
        if (result.status !== 'ready') return { ...state, status: result.status };

        const tracks = new Map(state.tracks.map((track) => [track.date, track]));
        for (const track of result.data.data) {
          if (!tracks.has(track.date)) tracks.set(track.date, track);
        }
        const entries = [...tracks.values()];
        const firstAdded = entries[state.tracks.length];
        const previousOldest = state.tracks.at(-1)?.date;
        const nextCursor = result.data.pagination.nextCursor;
        if (state.nextCursor !== null) {
          this.focusAfterRequest(this.pageButton()?.nativeElement, () =>
            firstAdded
              ? this.firstRowBefore(previousOldest)
              : nextCursor === null
                ? (this.firstRowBefore(previousOldest) ?? this.pageStatus()?.nativeElement)
                : undefined,
          );
        } else if (this.retrying()) {
          this.focusAfterRequest(
            this.retryButton()?.nativeElement,
            () => this.heading()?.nativeElement,
          );
        }
        this.retrying.set(false);
        return {
          status: 'ready',
          tracks: entries,
          nextCursor,
          addedCount: state.nextCursor === null ? null : entries.length - state.tracks.length,
        };
      }, this.initial),
    ),
    { initialValue: this.initial },
  );

  /** What the detail receives to restore this page on the way back. */
  protected readonly snapshot = computed((): HistoryState => ({
    ...this.state(),
    extras: this.extras(),
  }));
  protected readonly rows = computed(() => historyRows(this.state(), this.extras()));

  protected readonly months = computed(() => {
    const months = new Map<string, HistoryRow[]>();
    for (const row of this.rows()) {
      const key = row.date.slice(0, 7);
      const entries = months.get(key);
      if (entries) entries.push(row);
      else months.set(key, [row]);
    }
    return Array.from(months, ([key, rows]) => ({
      key,
      year: key.slice(0, 4),
      label: this.i18n.formatDate(key + '-01', 'month'),
      rows,
    }));
  });

  protected readonly paginationAnnouncement = computed(() => {
    const { status, tracks, nextCursor, addedCount: count } = this.state();
    const text = this.t().history;
    if (nextCursor !== null && status === 'loading') return text.loadingMore;
    if (status !== 'ready') return '';
    const added = count ? text.added(count) : '';
    const end = nextCursor === null && (tracks.length || count !== null) ? text.end : '';
    return [added, end].filter(Boolean).join(' ');
  });

  constructor() {
    let appliedFragment: string | null = null;
    if (this.playlists.length) {
      afterRenderEffect({
        write: () => {
          const fragment = this.fragment();
          if (this.state().status === 'loading' || fragment === appliedFragment) return;
          appliedFragment = fragment;
          if (fragment === 'playlists' && !this.origin) this.focusPlaylists();
        },
      });
    }
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.historyReturn.capture(this.snapshot()));
    const origin = this.origin;
    if (!origin && this.router.currentNavigation()?.previousNavigation) {
      afterNextRender({
        write: () => this.heading()?.nativeElement.focus({ preventScroll: true }),
      });
    }
    if (origin) {
      afterNextRender({
        write: () => {
          this.element.nativeElement
            .querySelector<HTMLAnchorElement>('a[href="' + origin.detailUrl + '"]')
            ?.focus({ preventScroll: true });
        },
      });
      this.router.events
        .pipe(
          filter((event) => event instanceof Scroll),
          take(1),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.scroller.scrollToPosition(origin.position));
    }
  }

  protected loadMore(): void {
    const { status, nextCursor } = this.state();
    if (status === 'error' || (status === 'ready' && nextCursor !== null)) {
      if (status === 'error' && nextCursor === null) this.retrying.set(true);
      this.requests.next(nextCursor);
    }
  }

  protected retryExtras(): void {
    if (this.extras().status === 'error') this.extraRequests.next();
  }

  /** The edition number of a daily edition of the first year, as in the edition page. */
  protected folio(row: HistoryRow): string | null {
    if (row.kind === 'extra' || !row.date.startsWith('2027-')) return null;
    return String((Date.parse(row.date) - editionStart) / millisecondsPerDay + 1).padStart(3, '0');
  }

  /** True when a day between this row and the newer one has no edition: the timeline shows the gap. */
  protected skippedBefore(rows: readonly HistoryRow[], index: number): boolean {
    const newer = rows[index - 1];
    const row = rows[index];
    if (!newer || !row || newer.date === row.date) return false;
    return (Date.parse(newer.date) - Date.parse(row.date)) / millisecondsPerDay > 1;
  }

  protected dateLabel(date: string): string {
    return this.i18n.formatDate(date);
  }

  protected jumpToPlaylists(event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.focusPlaylists();
  }

  /** Every special edition the API shows, newest first, read page by page. */
  private allExtras(): Observable<readonly Extra[]> {
    let pages = 1;
    return this.api.extras().pipe(
      expand((page) =>
        page.pagination.nextCursor !== null && pages++ < maxExtraPages
          ? this.api.extras(page.pagination.nextCursor)
          : EMPTY,
      ),
      reduce((all: readonly Extra[], page) => [...all, ...page.data], []),
    );
  }

  /** The first row older than `date`: where a new page of the history starts. */
  private firstRowBefore(date: string | undefined): HTMLElement | undefined {
    if (date === undefined) return undefined;
    return Array.from(this.element.nativeElement.querySelectorAll<HTMLElement>('a[data-day]')).find(
      (row) => row.dataset['day']! < date,
    );
  }

  private focusPlaylists(): void {
    const heading = this.playlistHeading()?.nativeElement;
    if (!heading) return;
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  }

  private focusAfterRequest(
    button: HTMLButtonElement | undefined,
    target: () => HTMLElement | null | undefined,
  ): void {
    if (!button || this.document.activeElement !== button) return;
    afterNextRender(
      {
        write: () => {
          const active = this.document.activeElement;
          if (active === button || (!button.isConnected && active === this.document.body)) {
            target()?.focus();
          }
        },
      },
      { injector: this.injector },
    );
  }
}
