import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { BrowserTimeZone } from './browser-time-zone';
import type { Extra, ExtraListResponse, Track, TrackListResponse } from './track';
import {
  hasApiErrorCode,
  isExtraId,
  isPublicationDate,
  parseExtraListResponse,
  parseExtraResponse,
  parseTrackListResponse,
  parseTrackResponse,
} from './track';

/**
 * A 404 that does not come from the Daywave API itself: API Gateway answers a route it does not
 * declare yet with `{"message":"Not Found"}` and no Daywave error code.
 */
const isGatewayNotFound = (error: HttpErrorResponse): boolean => {
  if (error.status !== 404) return false;
  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) return true;
  const inner = (body as Record<string, unknown>)['error'];
  return typeof inner !== 'object' || inner === null || !('code' in inner);
};

/** A page with no editions, for an API that does not serve special editions yet. */
const noExtras = (limit: number): ExtraListResponse => ({
  data: [],
  pagination: { limit, nextCursor: null },
});

@Injectable({ providedIn: 'root' })
export class TracksApi {
  private readonly http = inject(HttpClient);
  private readonly timeZone = inject(BrowserTimeZone);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');

  today(): Observable<Track | null> {
    return this.find('today');
  }

  byDate(date: string): Observable<Track | null> {
    return isPublicationDate(date)
      ? this.find(date)
      : throwError(() => new RangeError('Invalid publication date'));
  }

  history(cursor: string | null = null, limit = 30): Observable<TrackListResponse> {
    let params = new HttpParams().set('timezone', this.timeZone.timeZone).set('limit', limit);
    if (cursor !== null) params = params.set('cursor', cursor);
    return this.http
      .get<unknown>(this.baseUrl + '/tracks', { params, cache: 'no-store' })
      .pipe(map((value) => parseTrackListResponse(value, environment.fixtures)));
  }

  /**
   * Special editions the API already shows, newest first. They are visible from an absolute
   * instant, so no time zone is sent. An API without the route yet answers like an empty list.
   */
  extras(cursor: string | null = null, limit = 100): Observable<ExtraListResponse> {
    let params = new HttpParams().set('limit', limit);
    if (cursor !== null) params = params.set('cursor', cursor);
    return this.http.get<unknown>(this.baseUrl + '/extras', { params, cache: 'no-store' }).pipe(
      map((value) => parseExtraListResponse(value, environment.fixtures)),
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse &&
        ((error.status === 404 && hasApiErrorCode(error.error, 'ROUTE_NOT_FOUND')) ||
          isGatewayNotFound(error))
          ? of(noExtras(limit))
          : throwError(() => error),
      ),
    );
  }

  /** One special edition, or `null` while it is not public (future, unknown or withdrawn). */
  extra(date: string, id: string): Observable<Extra | null> {
    if (!isPublicationDate(date) || !isExtraId(id)) {
      return throwError(() => new RangeError('Invalid special edition'));
    }
    return this.http
      .get<unknown>(this.baseUrl + '/extras/' + date + '/' + id, { cache: 'no-store' })
      .pipe(
        map((value) => {
          const extra = parseExtraResponse(value, environment.fixtures).data;
          if (extra.date !== date || extra.id !== id) throw new Error('Unexpected special edition');
          return extra;
        }),
        catchError((error: unknown) =>
          error instanceof HttpErrorResponse &&
          ((error.status === 404 &&
            (hasApiErrorCode(error.error, 'EXTRA_NOT_FOUND') ||
              hasApiErrorCode(error.error, 'ROUTE_NOT_FOUND'))) ||
            isGatewayNotFound(error))
            ? of(null)
            : throwError(() => error),
        ),
      );
  }

  private find(date: string): Observable<Track | null> {
    const params = new HttpParams().set('timezone', this.timeZone.timeZone);
    return this.http
      .get<unknown>(this.baseUrl + '/tracks/' + date, { params, cache: 'no-store' })
      .pipe(
        map((value) => parseTrackResponse(value, environment.fixtures).data),
        catchError((error: unknown) =>
          error instanceof HttpErrorResponse &&
          error.status === 404 &&
          hasApiErrorCode(error.error, 'TRACK_NOT_FOUND')
            ? of(null)
            : throwError(() => error),
        ),
      );
  }
}
