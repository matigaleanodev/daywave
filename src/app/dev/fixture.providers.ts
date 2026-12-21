import { DOCUMENT } from '@angular/common';
import {
  HttpErrorResponse,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import type { EnvironmentProviders } from '@angular/core';
import { delay, mergeMap, of, throwError, timer } from 'rxjs';
import { isExtraId, isPublicationDate } from '../core/track';
import type {
  ErrorResponse,
  Extra,
  ExtraListResponse,
  ExtraResponse,
  Track,
  TrackListResponse,
  TrackResponse,
} from '../core/track';

/** Synthetic editions that cover long, accented and non-Latin text in both languages. */
const fixtureVariants: readonly Partial<Track>[] = [
  {
    title: 'Una ventana abierta',
    description: 'Esta es una muestra ficticia para explorar la interfaz.',
    descriptionEn: 'This is a fictional sample to explore the interface.',
  },
  {
    title: 'Una canción con un título larguísimo para revisar cortes de línea en pantallas chicas',
    artist: 'Orquesta Imaginaria de Prueba y sus Invitados Especiales',
  },
  { description: 'Solo hay nota en español para revisar el respaldo en inglés.' },
  { title: 'Ñandú, acentos & «comillas»', artist: 'Café Señal', album: 'Él/Ella' },
  { descriptionEn: 'Only the English note exists, to check the Spanish fallback.' },
  { title: '夜明けのうた', artist: 'Ансамбль примеров', album: 'Ἀρχή' },
];

const fixtureTracks: readonly Track[] = Array.from({ length: 35 }, (_, index) => {
  const date = new Date(Date.UTC(2027, 1, 4 - index)).toISOString().slice(0, 10);
  const spotifyTrackId = 'fixture-track-' + (index + 1);
  return {
    date,
    title: 'Estudio sonoro ' + (index + 1),
    artist: 'Artista de ejemplo',
    album: 'Sesiones de desarrollo',
    releaseYear: 1999,
    // Like the current API, most editions carry no Spotify fields; every third one keeps the
    // fictitious fields of an older API.
    ...(index % 3 === 2 && {
      spotifyTrackId,
      spotifyUrl: 'https://open.spotify.com/track/' + spotifyTrackId,
    }),
    selectionCriterion: 'development-fixture',
    createdAt: date + 'T00:00:00.000Z',
    ...(index % 2 === 0 && { coverUrl: '/fixtures/cover.svg' }),
    // An image that fails to load, to check the fallback without layout shifts or retries.
    ...(index % 6 === 4 && { coverUrl: '/fixtures/cover-unavailable.svg' }),
    ...(index >= fixtureVariants.length &&
      index % 2 === 0 && {
        description: 'Esta es una muestra ficticia para explorar la interfaz.',
        descriptionEn: 'This is a fictional sample to explore the interface.',
      }),
    ...fixtureVariants[index],
  };
});

/**
 * Synthetic special editions, as the API returns them: already visible and newest first. Two share
 * a date with a daily edition; the one on 2027-01-03 appears only after loading more history.
 */
export const fixtureExtras: readonly Extra[] = [
  {
    date: '2027-02-03',
    id: 'ext_fixture00002',
    publishAt: '2027-02-03T21:30:00.000Z',
    title: 'Edición extraordinaria con un título largo para revisar cortes de línea',
    artist: 'Conjunto Ficticio',
    album: 'Archivo especial',
    releaseYear: 1985,
    description: 'Segunda extraordinaria ficticia del mismo día, sin portada.',
    descriptionEn: 'Second fictional special edition of the same day, without a cover.',
  },
  {
    date: '2027-02-03',
    id: 'ext_fixture00001',
    publishAt: '2027-02-03T15:00:00.000Z',
    title: 'Canción extraordinaria',
    artist: 'Artista invitada',
    album: 'Sesión especial',
    releaseYear: 1977,
    coverUrl: '/fixtures/cover.svg',
    description: 'Una extraordinaria ficticia para revisar la vista.\n\nTiene dos párrafos.',
    descriptionEn: 'A fictional special edition to review the view.\n\nIt has two paragraphs.',
  },
  {
    date: '2027-01-03',
    id: 'ext_fixture00000',
    publishAt: '2027-01-03T12:00:00.000Z',
    title: 'Ñandú extraordinario',
    artist: 'Café Señal',
    album: 'Él/Ella',
    releaseYear: 2001,
    spotifyTrackId: 'fixture-extra-0',
    spotifyUrl: 'https://open.spotify.com/track/fixture-extra-0',
    coverUrl: '/fixtures/cover-unavailable.svg',
    description: 'Aparece al cargar más historial.',
    descriptionEn: 'It shows up after loading more history.',
  },
];

function fixtureError(status: number, code: ErrorResponse['error']['code'], message: string) {
  const error: ErrorResponse = { error: { code, message, requestId: 'local-fixtures' } };
  return timer(350).pipe(
    mergeMap(() => throwError(() => new HttpErrorResponse({ status, statusText: code, error }))),
  );
}

function fixtureResponse(
  body: TrackResponse | TrackListResponse | ExtraResponse | ExtraListResponse,
) {
  return of(new HttpResponse({ body })).pipe(delay(350));
}

function encodeCursor(date: string): string {
  return btoa(date).replace(/=+$/, '');
}

function decodeCursor(cursor: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const date = atob(cursor.replace(/-/g, '+').replace(/_/g, '/'));
    return isPublicationDate(date) && encodeCursor(date) === cursor ? date : null;
  } catch {
    return null;
  }
}

/**
 * `/api/extras` and `/api/extras/:date/:id`. `?fixture=no-extras` answers like an API that does not
 * serve special editions yet; `?fixture=extras-error` fails only these routes.
 */
function extrasResponse(url: string, scenario: string | null) {
  if (scenario === 'error' || scenario === 'extras-error') {
    return fixtureError(500, 'INTERNAL_ERROR', 'Fixture server error');
  }
  if (scenario === 'no-extras') return fixtureError(404, 'ROUTE_NOT_FOUND', 'Route not found');
  const extras = scenario === 'empty' ? [] : fixtureExtras;
  const [date, id] = url.slice('/api/extras/'.length).split('/');
  if (date === undefined || url === '/api/extras') {
    return fixtureResponse({ data: extras, pagination: { limit: 100, nextCursor: null } });
  }
  if (!isPublicationDate(date)) return fixtureError(400, 'INVALID_DATE', 'Invalid date');
  if (!isExtraId(id)) return fixtureError(400, 'INVALID_EXTRA_ID', 'Invalid special edition');
  const extra = extras.find((item) => item.date === date && item.id === id);
  return extra
    ? fixtureResponse({ data: extra })
    : fixtureError(404, 'EXTRA_NOT_FOUND', 'No special edition published with this key');
}

const fixtureInterceptor: HttpInterceptorFn = (request, next) => {
  const scenario = new URLSearchParams(inject(DOCUMENT).location.search).get('fixture');
  // Fixtures carry no Spotify content: playback is never available, and nothing leaves the app.
  if (
    request.method === 'GET' &&
    /^\/api\/(?:tracks\/[^/]+|extras\/[^/]+\/[^/]+)\/spotify$/.test(request.url)
  ) {
    return fixtureError(503, 'PLAYBACK_UNAVAILABLE', 'Playback is not available right now');
  }
  if (request.method === 'GET' && /^\/api\/extras(?:\/[^/]+\/[^/]+)?$/.test(request.url)) {
    return extrasResponse(request.url, scenario);
  }
  if (request.method !== 'GET' || !/^\/api\/tracks(?:\/[^/]+)?$/.test(request.url)) {
    return next(request);
  }

  if (scenario === 'error') return fixtureError(500, 'INTERNAL_ERROR', 'Fixture server error');

  const tracks = scenario === 'empty' ? [] : fixtureTracks;
  const date = request.url.slice('/api/tracks'.length + 1);
  if (!date) {
    const rawLimit = request.params.get('limit') ?? '30';
    const limit = Number(rawLimit);
    const cursor = request.params.get('cursor');
    const before = cursor === null ? null : decodeCursor(cursor);
    if (
      !/^\d+$/.test(rawLimit) ||
      limit < 1 ||
      limit > 100 ||
      (cursor !== null && before === null)
    ) {
      return fixtureError(400, 'INVALID_QUERY_PARAMETER', 'Invalid history query');
    }
    const available = before === null ? tracks : tracks.filter((track) => track.date < before);
    const data = available.slice(0, limit);
    const last = data.at(-1);
    return fixtureResponse({
      data,
      pagination: {
        limit,
        nextCursor: available.length > limit && last ? encodeCursor(last.date) : null,
      },
    });
  }

  if (date !== 'today' && !isPublicationDate(date)) {
    return fixtureError(400, 'INVALID_DATE', 'Invalid publication date');
  }

  const track = date === 'today' ? tracks[0] : tracks.find((item) => item.date === date);
  return track
    ? fixtureResponse({ data: track })
    : fixtureError(404, 'TRACK_NOT_FOUND', 'No track published for this date');
};

export const fixtureProviders: EnvironmentProviders[] = [
  provideHttpClient(withInterceptors([fixtureInterceptor])),
];
