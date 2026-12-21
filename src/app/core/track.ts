export interface Track {
  readonly date: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly releaseYear: number;
  readonly selectionCriterion: string;
  readonly createdAt: string;
  /**
   * Sent by older API versions only. The current API keeps no Spotify data: playback is resolved
   * on demand (`PlaybackApi`) and the cover by the Worker.
   */
  readonly spotifyTrackId?: string;
  /** Older API versions only, like `spotifyTrackId`. */
  readonly spotifyUrl?: string;
  /** Older API versions only; otherwise the Worker resolves the cover on demand. */
  readonly coverUrl?: string;
  /** Editorial note in Spanish. */
  readonly description?: string;
  /** Editorial note in English. Older API versions only send it on `GET /tracks/:date`. */
  readonly descriptionEn?: string;
}

/**
 * A special edition: one more song on a date, published from an absolute instant and never
 * numbered. It never replaces the daily edition and comes from `/extras`, never from `/tracks`.
 */
export interface Extra {
  /** Editorial date (`YYYY-MM-DD`): the day the edition belongs to. */
  readonly date: string;
  /** Unique within its date: the edition is `date` + `id`. */
  readonly id: string;
  /** UTC instant from which the API shows it, the same for every visitor. */
  readonly publishAt: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly releaseYear: number;
  /** Older API versions only, as in `Track`. */
  readonly spotifyTrackId?: string;
  readonly spotifyUrl?: string;
  readonly coverUrl?: string;
  readonly description: string;
  readonly descriptionEn: string;
}

/** Either kind of edition, as the shared components show it. */
export type Edition = Track | Extra;

export function isExtra(edition: Edition): edition is Extra {
  return 'publishAt' in edition;
}

export interface ExtraResponse {
  readonly data: Extra;
}

export interface ExtraListResponse {
  readonly data: readonly Extra[];
  readonly pagination: {
    readonly limit: number;
    readonly nextCursor: string | null;
  };
}

export interface TrackResponse {
  readonly data: Track;
}

export interface TrackListResponse {
  readonly data: readonly Track[];
  readonly pagination: {
    readonly limit: number;
    readonly nextCursor: string | null;
  };
}

export interface ErrorResponse {
  readonly error: {
    readonly code:
      | 'INVALID_DATE'
      | 'INVALID_QUERY_PARAMETER'
      | 'TRACK_NOT_FOUND'
      | 'INVALID_EXTRA_ID'
      | 'EXTRA_NOT_FOUND'
      | 'ROUTE_NOT_FOUND'
      | 'PLAYBACK_UNAVAILABLE'
      | 'INTERNAL_ERROR';
    readonly message: string;
    readonly requestId?: string;
  };
}

export function isPublicationDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

/** The segment after `#` in the edition key, as the public API validates it. */
export function isExtraId(value: unknown): value is string {
  return typeof value === 'string' && /^ext_[A-Za-z0-9_-]{12}$/.test(value);
}

/** Path of a special edition below the language prefix. */
export function extraPath(extra: Pick<Extra, 'date' | 'id'>): string {
  return '/extras/' + extra.date + '/' + extra.id;
}

const utcInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function isUtcInstant(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    utcInstant.test(value) &&
    isPublicationDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isImageUrl(value: unknown, fixtures: boolean): boolean {
  return (
    typeof value === 'string' &&
    ((fixtures && value.startsWith('/fixtures/')) ||
      (URL.canParse(value) && new URL(value).protocol === 'https:'))
  );
}

export function isSpotifyUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.origin === 'https://open.spotify.com' &&
    /^\/track\/[A-Za-z0-9_-]+$/.test(url.pathname) &&
    !url.username &&
    !url.password
  );
}

/**
 * Spotify fields that older API versions still send: each one is validated when present, and an
 * edition without them is complete.
 */
function hasValidLegacySpotify(value: Record<string, unknown>, fixtures: boolean): boolean {
  return (
    (value['spotifyTrackId'] === undefined || isNonEmptyString(value['spotifyTrackId'])) &&
    (value['spotifyUrl'] === undefined || isSpotifyUrl(value['spotifyUrl'])) &&
    (value['coverUrl'] === undefined || isImageUrl(value['coverUrl'], fixtures))
  );
}

function parseTrack(value: unknown, fixtures: boolean): Track {
  if (
    !isRecord(value) ||
    !['title', 'artist', 'album', 'selectionCriterion'].every((field) =>
      isNonEmptyString(value[field]),
    ) ||
    typeof value['date'] !== 'string' ||
    !isPublicationDate(value['date']) ||
    !Number.isInteger(value['releaseYear']) ||
    !isUtcInstant(value['createdAt']) ||
    !hasValidLegacySpotify(value, fixtures) ||
    (value['description'] !== undefined && typeof value['description'] !== 'string') ||
    (value['descriptionEn'] !== undefined && typeof value['descriptionEn'] !== 'string')
  ) {
    throw new Error('Invalid track response');
  }
  return value as unknown as Track;
}

function parseExtra(value: unknown, fixtures: boolean): Extra {
  if (
    !isRecord(value) ||
    !['title', 'artist', 'album', 'description', 'descriptionEn'].every((field) =>
      isNonEmptyString(value[field]),
    ) ||
    typeof value['date'] !== 'string' ||
    !isPublicationDate(value['date']) ||
    !isExtraId(value['id']) ||
    !isUtcInstant(value['publishAt']) ||
    !Number.isInteger(value['releaseYear']) ||
    !hasValidLegacySpotify(value, fixtures)
  ) {
    throw new Error('Invalid special edition response');
  }
  return value as unknown as Extra;
}

export function parseExtraResponse(value: unknown, fixtures = false): ExtraResponse {
  if (!isRecord(value)) throw new Error('Invalid special edition response');
  return { data: parseExtra(value['data'], fixtures) };
}

export function parseExtraListResponse(value: unknown, fixtures = false): ExtraListResponse {
  const { data, pagination } = parseList(value);
  return { data: data.map((extra) => parseExtra(extra, fixtures)), pagination };
}

function parseList(value: unknown): {
  data: unknown[];
  pagination: { limit: number; nextCursor: string | null };
} {
  if (!isRecord(value) || !Array.isArray(value['data']) || !isRecord(value['pagination'])) {
    throw new Error('Invalid history response');
  }
  const { limit, nextCursor } = value['pagination'];
  if (
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    value['data'].length > limit ||
    (nextCursor !== null && !isNonEmptyString(nextCursor))
  ) {
    throw new Error('Invalid history pagination');
  }
  return { data: value['data'], pagination: { limit, nextCursor } };
}

export function parseTrackResponse(value: unknown, fixtures = false): TrackResponse {
  if (!isRecord(value)) throw new Error('Invalid track response');
  return { data: parseTrack(value['data'], fixtures) };
}

export function parseTrackListResponse(value: unknown, fixtures = false): TrackListResponse {
  const { data, pagination } = parseList(value);
  return { data: data.map((track) => parseTrack(track, fixtures)), pagination };
}

export function hasApiErrorCode(value: unknown, code: ErrorResponse['error']['code']): boolean {
  if (!isRecord(value) || !isRecord(value['error'])) return false;
  const error = value['error'];
  return (
    error['code'] === code &&
    isNonEmptyString(error['message']) &&
    (error['requestId'] === undefined || typeof error['requestId'] === 'string')
  );
}
