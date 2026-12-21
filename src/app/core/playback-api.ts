import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';
import { map, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { BrowserTimeZone } from './browser-time-zone';
import { type Edition, isExtra, isSpotifyUrl } from './track';

/**
 * What the player needs to play an edition. It is resolved when the visitor opens the player and
 * lives only in the memory of that view: nothing keeps it in storage, a service worker or a cache.
 */
export interface Playback {
  readonly spotifyTrackId: string;
  readonly spotifyUrl: string;
}

const spotifyTrackId = /^[A-Za-z0-9]{22}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Only a track link on `open.spotify.com` whose ID is the one sent beside it. */
function playbackOf(id: unknown, url: unknown): Playback | null {
  if (typeof id !== 'string' || !spotifyTrackId.test(id) || !isSpotifyUrl(url)) return null;
  return new URL(url).pathname === '/track/' + id ? { spotifyTrackId: id, spotifyUrl: url } : null;
}

/** `GET /tracks/{date}/spotify` and `GET /extras/{date}/{id}/spotify`: `{ data: Playback }`. */
export function parsePlaybackResponse(value: unknown): Playback {
  const data = isRecord(value) ? value['data'] : undefined;
  const playback = isRecord(data) ? playbackOf(data['spotifyTrackId'], data['spotifyUrl']) : null;
  if (!playback) throw new Error('Invalid playback response');
  return playback;
}

/** The playback an older API still sends inside the edition, if it is valid. */
export function legacyPlayback(edition: Edition): Playback | null {
  const url = edition.spotifyUrl;
  if (!isSpotifyUrl(url)) return null;
  return playbackOf(edition.spotifyTrackId ?? new URL(url).pathname.split('/')[2], url);
}

/** The Worker route that sends the visitor to the edition on Spotify, resolved at that moment. */
export function listenPath(edition: Edition): string {
  return isExtra(edition)
    ? '/listen/extras/' + edition.date + '/' + edition.id
    : '/listen/tracks/' + edition.date;
}

/** Whether the Worker serves its own routes (`/covers`, `/listen`) on this origin. */
export const WORKER_ROUTES = new InjectionToken<boolean>('WORKER_ROUTES', {
  factory: () => environment.coverResolver,
});

/**
 * Where "Listen on Spotify" points: the Worker route when there is one, otherwise the link an older
 * API sent, otherwise nowhere.
 */
export function listenHref(edition: Edition, workerRoutes: boolean): string | null {
  return workerRoutes ? listenPath(edition) : (legacyPlayback(edition)?.spotifyUrl ?? null);
}

@Injectable({ providedIn: 'root' })
export class PlaybackApi {
  private readonly http = inject(HttpClient);
  private readonly timeZone = inject(BrowserTimeZone);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');

  /**
   * Resolves the edition's playback on demand, with the same visibility rules as the edition.
   * An older API that still sends it with the edition needs no request. Errors, including
   * `503 PLAYBACK_UNAVAILABLE`, reach the caller, which keeps the editorial content in view.
   * `cache: 'no-store'` reaches `fetch` because `provideHttpClient()` uses `FetchBackend` by
   * default in Angular 22 (an XHR backend would ignore it); the API also sends `no-store`.
   */
  resolve(edition: Edition): Observable<Playback> {
    const legacy = legacyPlayback(edition);
    if (legacy) return of(legacy);
    const request = isExtra(edition)
      ? this.http.get<unknown>(
          this.baseUrl + '/extras/' + edition.date + '/' + edition.id + '/spotify',
          {
            cache: 'no-store',
          },
        )
      : this.http.get<unknown>(this.baseUrl + '/tracks/' + edition.date + '/spotify', {
          params: new HttpParams().set('timezone', this.timeZone.timeZone),
          cache: 'no-store',
        });
    return request.pipe(map(parsePlaybackResponse));
  }
}
