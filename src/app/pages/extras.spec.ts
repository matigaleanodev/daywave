import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../environments/environment';
import { routes } from '../app.routes';
import { provideI18n } from '../core/i18n/provide-i18n';
import type { Extra, Track } from '../core/track';
import { spanishBrowser } from '../testing/languages';
import { apiError, sampleExtra, sampleTrack } from '../testing/sample-track';
import { historyRows } from './history-page';

const daily = (date: string): Track => ({ ...sampleTrack, date });
const extra = (date: string, id: string, publishAt = date + 'T18:00:00.000Z'): Extra => ({
  ...sampleExtra,
  date,
  id,
  publishAt,
});

describe('historyRows', () => {
  const ready = (data: readonly Extra[]) => ({ status: 'ready', data }) as const;
  const paths = (rows: { path: string }[]) => rows.map((row) => row.path);

  it('puts each special edition above the daily edition of its date', () => {
    const rows = historyRows(
      { status: 'ready', tracks: [daily('2027-01-03'), daily('2027-01-02')], nextCursor: null },
      ready([extra('2027-01-02', 'ext_aaaaaaaaaaaa'), extra('2027-01-03', 'ext_bbbbbbbbbbbb')]),
    );
    expect(paths(rows)).toEqual([
      '/extras/2027-01-03/ext_bbbbbbbbbbbb',
      '/tracks/2027-01-03',
      '/extras/2027-01-02/ext_aaaaaaaaaaaa',
      '/tracks/2027-01-02',
    ]);
    expect(rows[0]).toMatchObject({ kind: 'extra', extraId: 'ext_bbbbbbbbbbbb' });
  });

  it('orders the special editions of one date from the latest instant', () => {
    const rows = historyRows(
      { status: 'ready', tracks: [daily('2027-02-03')], nextCursor: null },
      ready([
        extra('2027-02-03', 'ext_early0000000', '2027-02-03T15:00:00.000Z'),
        extra('2027-02-03', 'ext_late00000000', '2027-02-03T21:30:00.000Z'),
      ]),
    );
    expect(paths(rows)).toEqual([
      '/extras/2027-02-03/ext_late00000000',
      '/extras/2027-02-03/ext_early0000000',
      '/tracks/2027-02-03',
    ]);
  });

  it('keeps a special edition older than the loaded days for a later page', () => {
    const tracks = [daily('2027-01-05')];
    const extras = ready([extra('2027-01-02', 'ext_old000000000')]);
    expect(paths(historyRows({ status: 'ready', tracks, nextCursor: 'next' }, extras))).toEqual([
      '/tracks/2027-01-05',
    ]);
    expect(paths(historyRows({ status: 'ready', tracks, nextCursor: null }, extras))).toEqual([
      '/tracks/2027-01-05',
      '/extras/2027-01-02/ext_old000000000',
    ]);
  });

  it('shows a special edition on a day without daily edition and without days at all', () => {
    expect(
      paths(historyRows({ status: 'ready', tracks: [], nextCursor: null }, ready([sampleExtra]))),
    ).toEqual(['/extras/2027-01-01/ext_test00000001']);
    expect(
      paths(historyRows({ status: 'loading', tracks: [], nextCursor: null }, ready([sampleExtra]))),
    ).toEqual([]);
  });

  it('keeps the daily editions when the special editions are not available', () => {
    const tracks = [daily('2027-01-02'), daily('2027-01-01')];
    for (const extras of [
      { status: 'loading' } as const,
      { status: 'error', error: new Error('x') } as const,
    ]) {
      expect(paths(historyRows({ status: 'ready', tracks, nextCursor: null }, extras))).toEqual([
        '/tracks/2027-01-02',
        '/tracks/2027-01-01',
      ]);
    }
  });
});

describe('Special edition pages', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const timezone = 'America/New_York';
  const root = () => harness.routeNativeElement!;
  const text = () => root().textContent ?? '';
  const historyRequest = () =>
    http.expectOne((req) => req.url.endsWith('/tracks') && req.params.get('timezone') === timezone);
  const extrasRequest = (cursor: string | null = null) =>
    http.expectOne(
      (req) =>
        req.url.endsWith('/extras') &&
        req.params.get('limit') === '100' &&
        req.params.get('cursor') === cursor &&
        !req.params.has('timezone'),
    );
  const extrasBody = (data: readonly Extra[], nextCursor: string | null = null) => ({
    data,
    pagination: { limit: 100, nextCursor },
  });
  const detailRequest = (date: string, id: string) =>
    http.expectOne(
      (req) => req.url.endsWith(`/extras/${date}/${id}`) && !req.params.has('timezone'),
    );
  const links = () =>
    Array.from(root().querySelectorAll<HTMLAnchorElement>('app-history-page section ul a'), (a) =>
      a.getAttribute('href'),
    );

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T17:00:00Z'));
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...new Intl.DateTimeFormat('en', { timeZone: timezone }).resolvedOptions(),
      timeZone: timezone,
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        spanishBrowser,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    http.verify();
  });

  it('interleaves a special edition in the history without an edition number', async () => {
    await harness.navigateByUrl('/history');
    historyRequest().flush({
      data: [daily('2027-01-02'), sampleTrack],
      pagination: { limit: 30, nextCursor: null },
    });
    extrasRequest().flush(extrasBody([sampleExtra]));
    harness.detectChanges();

    expect(links()).toEqual([
      '/tracks/2027-01-02',
      '/extras/2027-01-01/ext_test00000001',
      '/tracks/2027-01-01',
    ]);
    const row = root().querySelector('a[href="/extras/2027-01-01/ext_test00000001"]')!;
    expect(row.textContent).toContain(sampleExtra.title);
    expect(row.textContent).toContain('Edición extraordinaria');
    expect(row.querySelector('[data-folio]')).toBeNull();
    expect(root().querySelector('a[href="/tracks/2027-01-01"]')?.textContent).not.toContain(
      'Edición extraordinaria',
    );
  });

  it('keeps the daily history when the special editions fail and retries them', async () => {
    await harness.navigateByUrl('/history');
    historyRequest().flush({ data: [sampleTrack], pagination: { limit: 30, nextCursor: null } });
    extrasRequest().flush(apiError('INTERNAL_ERROR'), {
      status: 500,
      statusText: 'Server Error',
    });
    harness.detectChanges();
    expect(links()).toEqual(['/tracks/2027-01-01']);
    expect(text()).toContain('No pudimos cargar las ediciones extraordinarias.');

    const retry = Array.from(root().querySelectorAll('button')).find(
      (button) => button.previousElementSibling?.getAttribute('role') === 'alert',
    );
    retry!.click();
    extrasRequest().flush(extrasBody([sampleExtra]));
    harness.detectChanges();
    expect(links()).toEqual(['/extras/2027-01-01/ext_test00000001', '/tracks/2027-01-01']);
    expect(text()).not.toContain('No pudimos cargar las ediciones extraordinarias.');
  });

  it('reads every page of special editions before showing them', async () => {
    await harness.navigateByUrl('/history');
    historyRequest().flush({ data: [sampleTrack], pagination: { limit: 30, nextCursor: null } });
    extrasRequest().flush(extrasBody([extra('2027-01-01', 'ext_bbbbbbbbbbbb')], 'more'));
    extrasRequest('more').flush(
      extrasBody([extra('2027-01-01', 'ext_aaaaaaaaaaaa', '2027-01-01T10:00:00Z')]),
    );
    harness.detectChanges();
    expect(links()).toEqual([
      '/extras/2027-01-01/ext_bbbbbbbbbbbb',
      '/extras/2027-01-01/ext_aaaaaaaaaaaa',
      '/tracks/2027-01-01',
    ]);
  });

  it('lists the history without Spotify data and listens to a special edition through the Worker', async () => {
    const workerRoutes = environment.coverResolver;
    Object.assign(environment, { coverResolver: true });
    try {
      await harness.navigateByUrl('/history');
      historyRequest().flush({
        data: [sampleTrack],
        pagination: { limit: 30, nextCursor: null },
      });
      extrasRequest().flush(extrasBody([sampleExtra]));
      harness.detectChanges();
      expect(links()).toEqual(['/extras/2027-01-01/ext_test00000001', '/tracks/2027-01-01']);
      expect(root().querySelector('a[href*="open.spotify.com/track"]')).toBeNull();

      await harness.navigateByUrl('/extras/2027-01-01/ext_test00000001');
      detailRequest('2027-01-01', 'ext_test00000001').flush({ data: sampleExtra });
      harness.detectChanges();
      expect(text()).toContain(sampleExtra.description);
      expect(root().querySelector('a.listen')?.getAttribute('href')).toBe(
        '/listen/extras/2027-01-01/ext_test00000001',
      );
      http.expectNone((req) => req.url.includes('/spotify'));
    } finally {
      Object.assign(environment, { coverResolver: workerRoutes });
    }
  });

  it('opens a special edition from its direct link with both notes per language', async () => {
    await harness.navigateByUrl('/extras/2027-01-01/ext_test00000001');
    detailRequest('2027-01-01', 'ext_test00000001').flush({ data: sampleExtra });
    harness.detectChanges();
    expect(text()).toContain(sampleExtra.title);
    expect(text()).toContain('Edición extraordinaria');
    expect(text()).toContain(sampleExtra.description);
    expect(text()).not.toContain(sampleExtra.descriptionEn);
    expect(root().querySelector('[data-folio]')).toBeNull();
    expect(root().querySelector('time')?.dateTime).toBe('2027-01-01');
    expect(root().querySelector('.edition-back a')?.getAttribute('href')).toBe('/history');

    await harness.navigateByUrl('/en/extras/2027-01-01/ext_test00000001');
    harness.detectChanges();
    expect(text()).toContain('Special edition');
    expect(text()).toContain(sampleExtra.descriptionEn);
    expect(text()).not.toContain(sampleExtra.description);
  });

  it('reports an unknown special edition and an invalid address', async () => {
    await harness.navigateByUrl('/extras/2027-01-01/ext_missing00000');
    detailRequest('2027-01-01', 'ext_missing00000').flush(apiError('EXTRA_NOT_FOUND'), {
      status: 404,
      statusText: 'Not Found',
    });
    harness.detectChanges();
    expect(root().querySelector('h1')?.textContent).toContain(
      'No encontramos esta edición extraordinaria',
    );

    await harness.navigateByUrl('/extras/2027-02-30/ext_test00000001');
    harness.detectChanges();
    http.expectNone((req) => req.url.includes('/extras/'));
    expect(text()).toContain('Revisá la dirección');

    await harness.navigateByUrl('/extras/2027-01-01/no%20valido');
    harness.detectChanges();
    http.expectNone((req) => req.url.includes('/extras/'));
    expect(text()).toContain('Revisá la dirección');
  });

  it('retries a special edition that failed to load', async () => {
    await harness.navigateByUrl('/extras/2027-01-01/ext_test00000001');
    detailRequest('2027-01-01', 'ext_test00000001').flush(apiError('INTERNAL_ERROR'), {
      status: 500,
      statusText: 'Server Error',
    });
    harness.detectChanges();
    expect(text()).toContain('No pudimos cargar la edición extraordinaria');
    root().querySelector('button')!.click();
    harness.detectChanges();
    detailRequest('2027-01-01', 'ext_test00000001').flush({ data: sampleExtra });
    harness.detectChanges();
    expect(text()).toContain(sampleExtra.title);
  });

  it('returns to the history from a special edition without reloading it', async () => {
    await harness.navigateByUrl('/history');
    historyRequest().flush({ data: [sampleTrack], pagination: { limit: 30, nextCursor: null } });
    extrasRequest().flush(extrasBody([sampleExtra]));
    harness.detectChanges();
    root()
      .querySelector<HTMLAnchorElement>('a[href="/extras/2027-01-01/ext_test00000001"]')!
      .click();
    await harness.fixture.whenStable();
    detailRequest('2027-01-01', 'ext_test00000001').flush({ data: sampleExtra });
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(text()).toContain('Volver al historial');

    root().querySelector<HTMLAnchorElement>('.edition-back a')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(links()).toEqual(['/extras/2027-01-01/ext_test00000001', '/tracks/2027-01-01']);
    http.expectNone((req) => req.url.endsWith('/tracks') || req.url.endsWith('/extras'));
  });
});
