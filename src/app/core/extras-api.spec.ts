import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { apiError, legacySampleExtra, sampleExtra, sampleTrack } from '../testing/sample-track';
import { extraPath, isExtra, isExtraId, parseExtraListResponse, parseExtraResponse } from './track';
import { TracksApi } from './tracks-api';

describe('TracksApi special editions', () => {
  const api = () => TestBed.inject(TracksApi);
  let http: HttpTestingController;
  const base = environment.apiBaseUrl + '/extras';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists visible special editions without a time zone, with limit and cursor', () => {
    const next = vi.fn();
    api().extras('a+b').subscribe(next);
    const request = http.expectOne(base + '?limit=100&cursor=a%2Bb');
    expect(request.request.params.has('timezone')).toBe(false);
    expect(request.request.cache).toBe('no-store');
    const response = { data: [sampleExtra], pagination: { limit: 100, nextCursor: null } };
    request.flush(response);
    expect(next).toHaveBeenCalledWith(response);
  });

  it('treats an API without the route as an empty list, so the history still works', () => {
    const next = vi.fn();
    api().extras().subscribe(next);
    http
      .expectOne(base + '?limit=100')
      .flush(apiError('ROUTE_NOT_FOUND'), { status: 404, statusText: 'Not Found' });
    expect(next).toHaveBeenCalledWith({ data: [], pagination: { limit: 100, nextCursor: null } });
  });

  it.each([{ message: 'Not Found' }, null, '<html>Not Found</html>'])(
    'reads the API Gateway 404 of an undeclared route (%j) as an empty list',
    (body) => {
      const next = vi.fn();
      const error = vi.fn();
      api().extras().subscribe({ next, error });
      http.expectOne(base + '?limit=100').flush(body, { status: 404, statusText: 'Not Found' });
      expect(error).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith({ data: [], pagination: { limit: 100, nextCursor: null } });
    },
  );

  it('propagates a Daywave 404 with another code', () => {
    const error = vi.fn();
    api().extras().subscribe({ error });
    http
      .expectOne(base + '?limit=100')
      .flush(apiError('INTERNAL_ERROR'), { status: 404, statusText: 'Not Found' });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }));
  });

  it.each([
    [400, 'INVALID_QUERY_PARAMETER'],
    [500, 'INTERNAL_ERROR'],
  ] as const)('propagates list error %i %s', (status, code) => {
    const error = vi.fn();
    api().extras().subscribe({ error });
    http.expectOne(base + '?limit=100').flush(apiError(code), { status, statusText: code });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status }));
  });

  it('loads one special edition by date and id', () => {
    const next = vi.fn();
    api().extra(sampleExtra.date, sampleExtra.id).subscribe(next);
    const request = http.expectOne(base + '/' + sampleExtra.date + '/' + sampleExtra.id);
    expect(request.request.params.keys()).toEqual([]);
    request.flush({ data: sampleExtra });
    expect(next).toHaveBeenCalledWith(sampleExtra);
  });

  it.each(['EXTRA_NOT_FOUND', 'ROUTE_NOT_FOUND'] as const)(
    'maps a 404 %s to a special edition that is not public',
    (code) => {
      const next = vi.fn();
      api().extra(sampleExtra.date, sampleExtra.id).subscribe(next);
      http
        .expectOne(base + '/' + sampleExtra.date + '/' + sampleExtra.id)
        .flush(apiError(code), { status: 404, statusText: 'Not Found' });
      expect(next).toHaveBeenCalledWith(null);
    },
  );

  it('maps the API Gateway 404 of an undeclared route to a special edition that is not public', () => {
    const next = vi.fn();
    api().extra(sampleExtra.date, sampleExtra.id).subscribe(next);
    http
      .expectOne(base + '/' + sampleExtra.date + '/' + sampleExtra.id)
      .flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
    expect(next).toHaveBeenCalledWith(null);
  });

  it('rejects a response for another edition', () => {
    const error = vi.fn();
    api().extra(sampleExtra.date, sampleExtra.id).subscribe({ error });
    http
      .expectOne(base + '/' + sampleExtra.date + '/' + sampleExtra.id)
      .flush({ data: { ...sampleExtra, id: 'ext_other0000000' } });
    expect(error).toHaveBeenCalledOnce();
  });

  it.each([
    ['2027-02-30', 'ext_000000000001'],
    ['2027-01-01', '../tracks'],
    ['2027-01-01', ''],
    ['2027-01-01', '-leading'],
  ])('rejects %s / %s without an HTTP request', (date, id) => {
    const error = vi.fn();
    api().extra(date, id).subscribe({ error });
    http.expectNone(() => true);
    expect(error).toHaveBeenCalledWith(expect.any(RangeError));
  });
});

describe('special edition boundary', () => {
  it('accepts the public contract and tells both kinds of edition apart', () => {
    expect(parseExtraResponse({ data: sampleExtra })).toEqual({ data: sampleExtra });
    expect(isExtra(sampleExtra)).toBe(true);
    expect(isExtra(sampleTrack)).toBe(false);
    expect(extraPath(sampleExtra)).toBe('/extras/2027-01-01/ext_test00000001');
    expect(isExtraId('ext_01J-a_b9xYzQ')).toBe(true);
    // Same pattern as the API: `ext_` and 12 base64url characters, nothing else.
    for (const id of ['ext_01J.a-b', 'abc', 'ext_short', 'ext_0123456789abc', 'EXT_0123456789ab']) {
      expect(isExtraId(id)).toBe(false);
    }
  });

  it('accepts a special edition with or without the Spotify fields of an older API', () => {
    expect(parseExtraResponse({ data: legacySampleExtra })).toEqual({ data: legacySampleExtra });
    expect(isExtra(legacySampleExtra)).toBe(true);
    expect(() =>
      parseExtraResponse({ data: { ...legacySampleExtra, spotifyTrackId: '' } }),
    ).toThrow();
  });

  it.each([
    { publishAt: '2027-01-01' },
    { publishAt: '2027-01-01T18:00:00-03:00' },
    { publishAt: '2027-02-30T18:00:00Z' },
    { id: 'ext 1' },
    { date: '2027-1-1' },
    { description: '' },
    { descriptionEn: undefined },
    { spotifyUrl: 'https://example.com/track/1' },
    { coverUrl: 'http://example.com/cover' },
  ])('rejects malformed special editions: %o', (change) => {
    expect(() => parseExtraResponse({ data: { ...sampleExtra, ...change } })).toThrow();
  });

  it('validates list pagination like the history', () => {
    expect(() =>
      parseExtraListResponse({ data: [sampleExtra], pagination: { limit: 0, nextCursor: null } }),
    ).toThrow();
    expect(() =>
      parseExtraListResponse({ data: [{}], pagination: { limit: 30, nextCursor: null } }),
    ).toThrow();
  });
});
