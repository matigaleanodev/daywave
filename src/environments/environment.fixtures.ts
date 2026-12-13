export const environment = {
  apiBaseUrl: '/api',
  /** Resolve missing covers through the Worker's `/covers/:date` route (same origin). */
  coverResolver: false,
  fixtures: true,
  spotifyPlaylists: {},
  spotifyPlaylistPlayers: [] as readonly string[],
} as const;
