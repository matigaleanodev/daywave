export const environment = {
  apiBaseUrl: 'http://localhost:3000/api',
  /** Resolve missing covers through the Worker's `/covers/:date` route (same origin). */
  coverResolver: false,
  fixtures: false,
  spotifyPlaylists: {},
  spotifyPlaylistPlayers: [] as readonly string[],
} as const;
