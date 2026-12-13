import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';
import { HistoryReturn } from '../core/history-return';
import { I18n } from '../core/i18n/i18n';
import { loadState } from '../core/load-state';
import { extraPath, isExtraId, isPublicationDate } from '../core/track';
import { TracksApi } from '../core/tracks-api';
import { TrackFeature } from '../shared/track-feature';

/**
 * A special edition on its own address, `/extras/:date/:id`. The API decides whether it is public
 * (from its absolute instant); the page never compares it with the visitor's clock.
 */
@Component({
  selector: 'app-extra-page',
  imports: [RouterLink, TrackFeature],
  templateUrl: './extra-page.html',
  // Shares the way back to the history with the daily edition.
  styleUrl: './track-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExtraPage {
  private readonly api = inject(TracksApi);
  private readonly document = inject(DOCUMENT);
  private readonly route = inject(ActivatedRoute);
  private readonly navigatedInApp = inject(Router).currentNavigation()?.previousNavigation != null;
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly historyReturn = inject(HistoryReturn);
  private readonly stateHeading = viewChild<ElementRef<HTMLHeadingElement>>('stateHeading');
  private readonly edition = viewChild('edition', { read: ElementRef<HTMLElement> });
  private readonly retries = signal(0);
  private handledRetry = 0;
  private readonly keyChanges = this.route.paramMap.pipe(
    map((params) => ({ date: params.get('date') ?? '', id: params.get('id') ?? '' })),
    distinctUntilChanged((a, b) => a.date === b.date && a.id === b.id),
  );
  protected readonly key = toSignal(this.keyChanges, { requireSync: true });
  protected readonly fromHistory = this.historyReturn.record(extraPath(this.key()));
  /** Keeps the way back in the language chosen on this page. */
  protected readonly historyUrl = computed(() =>
    this.fromHistory ? this.i18n.localize(this.fromHistory) : this.i18n.link('/history'),
  );
  protected readonly state = toSignal(
    combineLatest([this.keyChanges, toObservable(this.retries)]).pipe(
      switchMap(([{ date, id }, retry]) => {
        const retrying = retry !== this.handledRetry;
        this.handledRetry = retry;
        if (!isPublicationDate(date) || !isExtraId(id)) return of({ status: 'invalid' } as const);
        return loadState(this.api.extra(date, id)).pipe(
          filter((result) => result.status !== 'loading'),
          startWith({ status: retrying ? 'retrying' : 'loading' } as const),
        );
      }),
    ),
    { initialValue: { status: 'loading' } as const },
  );

  constructor() {
    let settled: string | undefined;
    let previousStatus = this.state().status;
    afterRenderEffect({
      write: () => {
        const status = this.state().status;
        const key = extraPath(this.key());
        const heading =
          this.edition()?.nativeElement.querySelector('h1') ?? this.stateHeading()?.nativeElement;
        if (heading && status !== 'loading' && status !== 'retrying') {
          const movedToNewPage = key !== settled && (settled !== undefined || this.navigatedInApp);
          const retried = previousStatus === 'retrying';
          if (
            movedToNewPage ||
            (retried && (this.document.activeElement === this.document.body || status === 'error'))
          ) {
            heading.focus({ preventScroll: true });
          }
          settled = key;
        }
        previousStatus = status;
      },
    });
  }

  protected retry(): void {
    if (this.state().status !== 'error' || this.retries() !== this.handledRetry) return;
    this.retries.update((value) => value + 1);
  }
}
