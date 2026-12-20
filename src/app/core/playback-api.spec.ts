import { FetchBackend, HttpBackend, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { appConfig } from '../app.config';
import {
  apiError,
  legacySampleExtra,
  legacySampleTrack,
  sampleExtra,
  sampleTrack,
} from '../testing/sample-track';
import {
  legacyPlayback,
  listenHref,
  listenPath,
  parsePlaybackResponse,
  PlaybackApi,
} from './playback-api';

// Synthetic identifiers only: nothing here comes from Spotify.
const id = 'x'.repeat(21) + '1';
const playback = { spotifyTrackId: id, spotifyUrl: 'https://open.spotify.com/track/' + id };

describe('PlaybackApi', () => {
  const api = () => TestBed.inject(PlaybackApi);
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const timeZone = 'America/New_York';

  beforeEach(() => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions(),
      timeZone,
    });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('asks for the daily edition on demand, with its time zone and without any cache', () => {
    const next = vi.fn();
    api().resolve(sampleTrack).subscribe(next);
    const request = http.expectOne(`${base}/tracks/2027-01-01/spotify?timezone=${timeZone}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.cache).toBe('no-store');
    request.flush({ data: playback });
    expect(next).toHaveBeenCalledWith(playback);
  });

  it('asks for a special edition by date and identifier, without a time zone', () => {
    const next = vi.fn();
    api().resolve(sampleExtra).subscribe(next);
    const request = http.expectOne(`${base}/extras/2027-01-01/ext_test00000001/spotify`);
    expect(request.request.params.has('timezone')).toBe(false);
    expect(request.request.cache).toBe('no-store');
    request.flush({ data: playback });
    expect(next).toHaveBeenCalledWith(playback);
  });

  it('passes a 503 PLAYBACK_UNAVAILABLE on to the caller', () => {
    const error = vi.fn();
    api().resolve(sampleTrack).subscribe({ error });
    http
      .expectOne(() => true)
      .flush(apiError('PLAYBACK_UNAVAILABLE'), { status: 503, statusText: 'Unavailable' });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 503 }));
  });

  it('passes a network error on to the caller', () => {
    const error = vi.fn();
    api().resolve(sampleExtra).subscribe({ error });
    http.expectOne(() => true).error(new ProgressEvent('error'));
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
  });

  it('rejects a response that is not a Spotify track link for the same ID', () => {
    for (const data of [
      { ...playback, spotifyUrl: 'https://open.spotify.com/track/' + 'y'.repeat(22) },
      { ...playback, spotifyUrl: 'https://open.spotify.com.example.test/track/' + id },
      { ...playback, spotifyUrl: 'https://open.spotify.com/album/' + id },
      { ...playback, spotifyTrackId: 'short' },
      { spotifyUrl: playback.spotifyUrl },
    ]) {
      const error = vi.fn();
      api().resolve(sampleTrack).subscribe({ error });
      http.expectOne(() => true).flush({ data });
      expect(error).toHaveBeenCalled();
    }
  });

  it('needs no request when an older API sent the playback with the edition', () => {
    const next = vi.fn();
    api().resolve(legacySampleTrack).subscribe(next);
    api().resolve(legacySampleExtra).subscribe(next);
    http.expectNone(() => true);
    expect(next).toHaveBeenNthCalledWith(1, {
      spotifyTrackId: legacySampleTrack.spotifyTrackId,
      spotifyUrl: legacySampleTrack.spotifyUrl,
    });
    expect(next).toHaveBeenNthCalledWith(2, {
      spotifyTrackId: legacySampleExtra.spotifyTrackId,
      spotifyUrl: legacySampleExtra.spotifyUrl,
    });
  });

  it('keeps nothing in browser storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const open = globalThis.indexedDB ? vi.spyOn(globalThis.indexedDB, 'open') : undefined;
    const next = vi.fn();
    api().resolve(sampleTrack).subscribe(next);
    http.expectOne(() => true).flush({ data: playback });
    api().resolve(sampleTrack).subscribe(next);
    // A second resolution asks again: there is no cache of its own.
    http.expectOne(() => true).flush({ data: playback });
    expect(next).toHaveBeenCalledTimes(2);
    expect(setItem).not.toHaveBeenCalled();
    expect(open ?? vi.fn()).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(id);
  });
});

// The browser cache is skipped only if the request goes through `fetch`: Angular 22's
// `provideHttpClient()` uses `FetchBackend` by default, and an XHR backend would ignore `cache`.
describe('PlaybackApi through the app HTTP backend', () => {
  afterEach(() => vi.restoreAllMocks());

  it('the app uses the fetch backend, so `fetch` is called with `cache: no-store`', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: playback }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    TestBed.configureTestingModule({
      providers: appConfig.providers,
    });
    expect(TestBed.inject(HttpBackend)).toBeInstanceOf(FetchBackend);
    const result = await new Promise((resolve, reject) =>
      TestBed.inject(PlaybackApi).resolve(sampleTrack).subscribe({ next: resolve, error: reject }),
    );
    expect(result).toEqual(playback);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ cache: 'no-store' }));
  });
});

describe('playback boundary', () => {
  it('parses the playback envelope', () => {
    expect(parsePlaybackResponse({ data: playback })).toEqual(playback);
    for (const value of [null, {}, { data: null }, { data: { ...playback, spotifyUrl: 1 } }]) {
      expect(() => parsePlaybackResponse(value)).toThrow();
    }
  });

  it('reads an older API playback only when its fields are valid', () => {
    expect(legacyPlayback(sampleTrack)).toBeNull();
    expect(legacyPlayback(legacySampleTrack)?.spotifyTrackId).toBe(
      legacySampleTrack.spotifyTrackId,
    );
    expect(legacyPlayback({ ...legacySampleTrack, spotifyTrackId: 'y'.repeat(22) })).toBeNull();
  });

  it('points "Listen on Spotify" at the Worker, or at an older link where there is no Worker', () => {
    expect(listenPath(sampleTrack)).toBe('/listen/tracks/2027-01-01');
    expect(listenPath(sampleExtra)).toBe('/listen/extras/2027-01-01/ext_test00000001');
    expect(listenHref(legacySampleTrack, true)).toBe('/listen/tracks/2027-01-01');
    expect(listenHref(legacySampleTrack, false)).toBe(legacySampleTrack.spotifyUrl);
    expect(listenHref(sampleTrack, false)).toBeNull();
  });
});
