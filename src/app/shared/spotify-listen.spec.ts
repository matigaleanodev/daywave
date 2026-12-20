import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { spanishBrowser } from '../testing/languages';
import { SpotifyListen } from './spotify-listen';
import { SongPlayback } from './spotify-playback';
import { SpotifyPlayers, type SpotifyEmbedController } from './spotify-players';

describe('SpotifyListen', () => {
  let ready: (() => void) | undefined;
  const controller = {
    addListener: vi.fn((name: string, listener: () => void) => {
      if (name === 'ready') ready = listener;
    }),
    pause: vi.fn(),
    destroy: vi.fn(),
  } satisfies SpotifyEmbedController;
  const players = {
    create: vi.fn(async (element: HTMLElement): Promise<SpotifyEmbedController> => {
      element.replaceWith(Object.assign(document.createElement('iframe'), { src: 'about:blank' }));
      return controller;
    }),
    release: vi.fn(),
  };

  const render = (uri = 'spotify:track:SyntheticTrackId000001') => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        SongPlayback,
        { provide: SpotifyPlayers, useValue: players },
        spanishBrowser,
      ],
    });
    const fixture = TestBed.createComponent(SpotifyListen);
    fixture.componentRef.setInput('uri', uri);
    fixture.componentRef.setInput('subject', 'Slide Away, de Oasis');
    fixture.componentRef.setInput('url', 'https://open.spotify.com/track/SyntheticTrackId000001');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, button: element.querySelector('button')! };
  };
  const settle = async (fixture: ReturnType<typeof render>['fixture']) => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    ready = undefined;
  });

  it('requests nothing from Spotify until the visitor opens it', () => {
    const { element, button } = render();
    expect(players.create).not.toHaveBeenCalled();
    expect(element.querySelector('iframe')).toBeNull();
    expect(button.textContent).toContain('Escuchar acá');
    expect(button.getAttribute('aria-label')).toBe('Escuchar acá: Slide Away, de Oasis');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const panel = element.querySelector(`#${button.getAttribute('aria-controls')}`)!;
    expect(panel.hasAttribute('hidden')).toBe(true);
  });

  it('opens an accessible official player and destroys it when closed', async () => {
    const { fixture, element, button } = render();
    button.click();
    await settle(fixture);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.textContent).toContain('Ocultar reproductor');
    expect(button.getAttribute('aria-label')).toBe('Ocultar reproductor: Slide Away, de Oasis');
    expect(players.create).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'spotify:track:SyntheticTrackId000001',
      152,
    );
    expect(element.querySelector('iframe')?.title).toBe(
      'Reproductor de Spotify: Slide Away, de Oasis',
    );
    expect(element.querySelector('[role="status"]')?.textContent).toContain('Cargando');
    expect(element.textContent).toContain('Spotify puede usar cookies');
    const privacy = element.querySelector('.player-note a');
    expect(privacy?.getAttribute('href')).toBe('/privacidad');
    expect(privacy?.getAttribute('target')).toBe('_blank');

    ready!();
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'Reproductor de Spotify listo',
    );

    button.click();
    fixture.detectChanges();
    expect(players.release).toHaveBeenCalledWith(controller);
    expect(element.querySelector('iframe')).toBeNull();
    expect(document.activeElement === button || !element.contains(document.activeElement)).toBe(
      true,
    );
  });

  it('destroys the player when the view is left', async () => {
    const { fixture, button } = render();
    button.click();
    await settle(fixture);
    fixture.destroy();
    expect(players.release).toHaveBeenCalledWith(controller);
  });

  it('closes when the song changes', async () => {
    const { fixture, element, button } = render();
    button.click();
    await settle(fixture);
    fixture.componentRef.setInput('uri', 'spotify:track:SyntheticTrackId000002');
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(players.release).toHaveBeenCalledWith(controller);
    expect(element.querySelector('iframe')).toBeNull();
  });

  it('keeps the Spotify link when the player is blocked', async () => {
    players.create.mockRejectedValueOnce(new Error('blocked'));
    const { fixture, element, button } = render();
    button.click();
    await settle(fixture);
    const alert = element.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('No pudimos cargar el reproductor');
    const link = alert.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://open.spotify.com/track/SyntheticTrackId000001');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('reports and releases a player that never becomes ready', async () => {
    vi.useFakeTimers();
    const { fixture, element, button } = render();
    button.click();
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(20_000);
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'No pudimos cargar el reproductor',
    );
    expect(players.release).toHaveBeenCalledWith(controller);
    ready?.();
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('releases a player created after the view was closed', async () => {
    let finish!: (value: SpotifyEmbedController) => void;
    players.create.mockImplementationOnce(
      () => new Promise<SpotifyEmbedController>((resolve) => (finish = resolve)),
    );
    const { fixture, button } = render();
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    button.click();
    fixture.detectChanges();
    finish(controller);
    await Promise.resolve();
    expect(players.release).toHaveBeenCalledWith(controller);
  });

  describe('song playback state', () => {
    const openPlayer = async () => {
      const view = render();
      view.button.click();
      await settle(view.fixture);
      return { ...view, playback: TestBed.inject(SongPlayback) };
    };
    const report = (element: HTMLElement) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://open.spotify.com',
          source: element.querySelector('iframe')!.contentWindow,
          data: {
            type: 'playback_update',
            payload: {
              isPaused: false,
              isBuffering: false,
              duration: 30_000,
              position: 1000,
              playingURI: 'spotify:track:SyntheticTrackId000001',
            },
          },
        }),
      );

    it('follows the player and never sends it commands', async () => {
      const { element, playback } = await openPlayer();
      report(element);
      expect(playback.playing()).toBe(true);
      expect(controller.pause).not.toHaveBeenCalled();
    });

    it.each(['closing the player', 'changing the song', 'leaving the view'])(
      'resets after %s',
      async (action) => {
        const { fixture, element, button, playback } = await openPlayer();
        report(element);
        if (action === 'closing the player') button.click();
        if (action === 'changing the song') {
          fixture.componentRef.setInput('uri', 'spotify:track:SyntheticTrackId000002');
        }
        if (action === 'leaving the view') fixture.destroy();
        else fixture.detectChanges();
        expect(playback.playing()).toBe(false);
      },
    );
  });

  it('hides the control for values that are not Spotify URIs', () => {
    const { element } = render('spotify:track:../album/x');
    expect(element.querySelector('button')).toBeNull();
  });
});
