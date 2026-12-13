export const environment = {
  apiBaseUrl: '/api',
  /** Resolve missing covers through the Worker's `/covers/:date` route (same origin). */
  coverResolver: true,
  fixtures: false,
  spotifyPlaylists: {},
  spotifyPlaylistPlayers: [] as readonly string[],
} as const;
