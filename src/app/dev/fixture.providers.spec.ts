import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { fixtureProviders as defaultProviders } from '../core/fixture.providers';
import {
  parseExtraListResponse,
  parseExtraResponse,
  parseTrackListResponse,
  parseTrackResponse,
} from '../core/track';
import { fixtureProviders } from './fixture.providers';

describe('Fixture HTTP responses', () => {
  let http: HttpClient;
  let location: { search: string };
  const timezone = 'Pacific/Auckland';

  beforeEach(() => {
    location = { search: '' };
    TestBed.configureTestingModule({
      providers: [
        ...fixtureProviders,
        provideHttpClientTesting(),
        { provide: DOCUMENT, useValue: { location } },
      ],
    });
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('keeps the default provider list empty', () => {
    expect(defaultProviders).toEqual([]);
  });

  it('returns matching fixture envelopes when the requests carry a time zone', async () => {
    const params = { timezone };
    const today = parseTrackResponse(
      await firstValueFrom(http.get('/api/tracks/today', { params })),
      true,
    );
    const detail = await firstValueFrom(http.get('/api/tracks/' + today.data.date, { params }));
    expect(detail).toEqual(today);

    const first = parseTrackListResponse(
      await firstValueFrom(http.get('/api/tracks', { params })),
      true,
    );
    const cursor = first.pagination.nextCursor;
    expect(first.data).toHaveLength(30);
    expect(first.data[0]?.date).toBe(today.data.date);
    expect(first.data[1]?.coverUrl).toBeUndefined();
    expect(first.data[1]?.description).toBeUndefined();
    expect(cursor).toBeTruthy();

    const last = parseTrackListResponse(
      await firstValueFrom(http.get('/api/tracks', { params: { ...params, cursor: cursor! } })),
      true,
    );
    expect(last.data).toHaveLength(5);
    expect(last.data[0]!.date < first.data.at(-1)!.date).toBe(true);
    expect(last.pagination).toEqual({ limit: 30, nextCursor: null });
  });

  it('serves editions with and without the Spotify fields of an older API', async () => {
    const list = parseTrackListResponse(
      await firstValueFrom(http.get('/api/tracks', { params: { timezone } })),
      true,
    );
    expect(list.data.some((track) => track.spotifyUrl === undefined)).toBe(true);
    expect(list.data.some((track) => track.spotifyUrl !== undefined)).toBe(true);
    const extras = parseExtraListResponse(await firstValueFrom(http.get('/api/extras')), true);
    expect(extras.data.some((extra) => extra.spotifyUrl === undefined)).toBe(true);
    expect(extras.data.some((extra) => extra.spotifyUrl !== undefined)).toBe(true);
  });

  it('never resolves playback: fixtures carry no Spotify content', async () => {
    for (const url of [
      '/api/tracks/2027-02-04/spotify',
      '/api/extras/2027-02-03/ext_fixture00001/spotify',
    ]) {
      await expect(firstValueFrom(http.get(url))).rejects.toMatchObject({
        status: 503,
        error: { error: { code: 'PLAYBACK_UNAVAILABLE' } },
      });
    }
  });

  it('simulates an empty history and an unpublished song', async () => {
    location.search = '?fixture=empty';
    await expect(firstValueFrom(http.get('/api/tracks'))).resolves.toEqual({
      data: [],
      pagination: { limit: 30, nextCursor: null },
    });
    await expect(firstValueFrom(http.get('/api/tracks/today'))).rejects.toMatchObject({
      status: 404,
      error: { error: { code: 'TRACK_NOT_FOUND', requestId: 'local-fixtures' } },
    });
  });

  it('simulates invalid queries and server errors with error envelopes', async () => {
    await expect(
      firstValueFrom(http.get('/api/tracks', { params: { cursor: 'invalid' } })),
    ).rejects.toMatchObject({
      status: 400,
      error: { error: { code: 'INVALID_QUERY_PARAMETER' } },
    });
    location.search = '?fixture=error';
    await expect(firstValueFrom(http.get('/api/tracks/today'))).rejects.toMatchObject({
      status: 500,
      error: { error: { code: 'INTERNAL_ERROR' } },
    });
  });

  it('serves valid special editions that share a date with a daily edition', async () => {
    const list = parseExtraListResponse(await firstValueFrom(http.get('/api/extras')), true);
    expect(list.pagination).toEqual({ limit: 100, nextCursor: null });
    expect(list.data.length).toBeGreaterThan(1);
    const [first] = list.data;
    const detail = parseExtraResponse(
      await firstValueFrom(http.get('/api/extras/' + first!.date + '/' + first!.id)),
      true,
    );
    expect(detail.data).toEqual(first);
    const tracks = parseTrackListResponse(await firstValueFrom(http.get('/api/tracks')), true);
    expect(tracks.data.some((track) => track.date === first!.date)).toBe(true);
    expect(tracks.data.some((track) => 'publishAt' in track)).toBe(false);
  });

  it('simulates special editions that are missing, failing or not served yet', async () => {
    await expect(
      firstValueFrom(http.get('/api/extras/2027-02-03/ext_unknown00000')),
    ).rejects.toMatchObject({ status: 404, error: { error: { code: 'EXTRA_NOT_FOUND' } } });
    await expect(
      firstValueFrom(http.get('/api/extras/2027-02-30/ext_000000000001')),
    ).rejects.toMatchObject({
      status: 400,
      error: { error: { code: 'INVALID_DATE' } },
    });
    location.search = '?fixture=no-extras';
    await expect(firstValueFrom(http.get('/api/extras'))).rejects.toMatchObject({
      status: 404,
      error: { error: { code: 'ROUTE_NOT_FOUND' } },
    });
    location.search = '?fixture=extras-error';
    await expect(firstValueFrom(http.get('/api/extras'))).rejects.toMatchObject({ status: 500 });
    await expect(firstValueFrom(http.get('/api/tracks'))).resolves.toBeTruthy();
    location.search = '?fixture=empty';
    await expect(firstValueFrom(http.get('/api/extras'))).resolves.toEqual({
      data: [],
      pagination: { limit: 100, nextCursor: null },
    });
  });
});
