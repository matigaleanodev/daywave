import type { ErrorResponse, Extra, Track } from '../core/track';

/** A daily edition as the current API sends it: editorial data only, no Spotify fields. */
export const sampleTrack = {
  date: '2027-01-01',
  title: 'Test track',
  artist: 'Test artist',
  album: 'Test album',
  releaseYear: 1999,
  selectionCriterion: 'test',
  createdAt: '2027-01-01T00:00:00.000Z',
} as const satisfies Track;

/** Synthetic Spotify fields that older API versions still send. */
export const legacySpotify = {
  spotifyTrackId: 'SyntheticTrackId000001',
  spotifyUrl: 'https://open.spotify.com/track/SyntheticTrackId000001',
} as const;

export const legacySampleTrack = { ...sampleTrack, ...legacySpotify } as const satisfies Track;

export const sampleTrackWithEditorial = {
  ...sampleTrack,
  coverUrl: 'https://example.com/cover.webp',
  description: 'Test selection only.',
} as const satisfies Track;

export const sampleExtra = {
  date: '2027-01-01',
  id: 'ext_test00000001',
  publishAt: '2027-01-01T18:00:00.000Z',
  title: 'Test special track',
  artist: 'Test special artist',
  album: 'Test special album',
  releaseYear: 1971,
  description: 'Nota de prueba en español.',
  descriptionEn: 'Test note in English.',
} as const satisfies Extra;

export const legacySampleExtra = {
  ...sampleExtra,
  spotifyTrackId: 'SyntheticExtraId000001',
  spotifyUrl: 'https://open.spotify.com/track/SyntheticExtraId000001',
} as const satisfies Extra;

export function apiError(code: ErrorResponse['error']['code']): ErrorResponse {
  return { error: { code, message: 'Test API error', requestId: 'test-request' } };
}
