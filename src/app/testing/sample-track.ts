import type { ErrorResponse, Extra, Track } from '../core/track';

export const sampleTrack = {
  date: '2027-01-01',
  title: 'Test track',
  artist: 'Test artist',
  album: 'Test album',
  releaseYear: 1999,
  spotifyTrackId: '1234567890123456789012',
  spotifyUrl: 'https://open.spotify.com/track/1234567890123456789012',
  selectionCriterion: 'test',
  createdAt: '2027-01-01T00:00:00.000Z',
} as const satisfies Track;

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
  spotifyTrackId: '2234567890123456789012',
  spotifyUrl: 'https://open.spotify.com/track/2234567890123456789012',
  description: 'Nota de prueba en español.',
  descriptionEn: 'Test note in English.',
} as const satisfies Extra;

export function apiError(code: ErrorResponse['error']['code']): ErrorResponse {
  return { error: { code, message: 'Test API error', requestId: 'test-request' } };
}
