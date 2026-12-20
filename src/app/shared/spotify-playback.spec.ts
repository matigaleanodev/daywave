import { watchPlayback } from './spotify-playback';

const uri = 'spotify:track:SyntheticTrackId000001';
const playing = {
  isPaused: false,
  isBuffering: false,
  duration: 29_713,
  position: 989,
  playingURI: uri,
};

describe('watchPlayback', () => {
  const frame = document.createElement('iframe');
  let states: boolean[];
  let stop: () => void;
  let visibility: DocumentVisibilityState;

  const send = (
    payload: unknown,
    {
      origin = 'https://open.spotify.com',
      source = frame.contentWindow as MessageEventSource | null,
      type = 'playback_update',
    } = {},
  ) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type, payload }, origin, source }));
  const setVisibility = (value: DocumentVisibilityState) => {
    visibility = value;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.append(frame);
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    states = [];
    stop = watchPlayback(frame, uri, (value) => states.push(value));
  });

  afterEach(() => {
    stop();
    frame.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const current = () => states.at(-1) ?? false;

  it('follows play, pause and resume', () => {
    send(playing);
    expect(current()).toBe(true);
    send({ ...playing, isPaused: true });
    expect(current()).toBe(false);
    send({ ...playing, position: 2051 });
    expect(current()).toBe(true);
    expect(states).toEqual([true, false, true]);
  });

  it('stops while buffering', () => {
    send(playing);
    send({ ...playing, isBuffering: true });
    expect(current()).toBe(false);
  });

  it('stops when the track reaches its end', () => {
    send(playing);
    send({ ...playing, position: playing.duration });
    expect(current()).toBe(false);
  });

  it('keeps going while updates arrive and stops 2.5 seconds after the last one', () => {
    send(playing);
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(1063);
      send(playing);
    }
    vi.advanceTimersByTime(2499);
    expect(states).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(states).toEqual([true, false]);
  });

  it('ignores messages from another origin, window or type', () => {
    send(playing, { origin: 'https://open.spotify.com.example.com' });
    send(playing, { origin: 'null' });
    send(playing, { source: window });
    send(playing, { source: null });
    send(playing, { type: 'playback_started' });
    expect(states).toEqual([]);
  });

  it('ignores another track and malformed payloads', () => {
    send({ ...playing, playingURI: 'spotify:track:SyntheticTrackId000002' });
    send(undefined);
    send(null);
    send('playing');
    send({ ...playing, isPaused: undefined });
    send({ ...playing, position: '1' });
    send({ ...playing, duration: undefined });
    window.dispatchEvent(
      new MessageEvent('message', {
        data: null,
        origin: 'https://open.spotify.com',
        source: frame.contentWindow,
      }),
    );
    expect(states).toEqual([]);
  });

  it('treats a malformed update as a reason to stop', () => {
    send(playing);
    send({ playingURI: uri });
    expect(current()).toBe(false);
  });

  it('stops in a background tab and waits for a new update when it comes back', () => {
    send(playing);
    setVisibility('hidden');
    expect(current()).toBe(false);
    send(playing);
    expect(current()).toBe(false);
    setVisibility('visible');
    expect(current()).toBe(false);
    send(playing);
    expect(current()).toBe(true);
  });

  it('reports stopped and removes listeners and timers when disposed', () => {
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    send(playing);
    stop();
    expect(current()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeWindow).toHaveBeenCalledWith('message', expect.any(Function));
    expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    send(playing);
    expect(current()).toBe(false);
  });
});
