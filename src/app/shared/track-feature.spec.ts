import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import { SpotifyPlayers, type SpotifyEmbedController } from './spotify-players';
import { SongPlayback } from './spotify-playback';
import { TrackFeature } from './track-feature';
import { spanishBrowser } from '../testing/languages';
import { apiError, sampleExtra, sampleTrackWithEditorial } from '../testing/sample-track';
import { BROWSER_LANGUAGES } from '../core/i18n/i18n';
import { WORKER_ROUTES } from '../core/playback-api';

beforeEach(() =>
  TestBed.configureTestingModule({
    providers: [spanishBrowser, provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  }),
);

function render(description: string): HTMLElement {
  const fixture = TestBed.createComponent(TrackFeature);
  fixture.componentRef.setInput('track', {
    date: '2027-01-03',
    title: 'Sample title',
    artist: 'Sample artist',
    album: 'Sample album',
    releaseYear: 2020,
    spotifyUrl: 'https://open.spotify.com/track/xxxxxxxxxxxxxxxxxxxxx1',
    description,
  });
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('TrackFeature editorial note', () => {
  it.each(['Una canción para empezar.', 'Árboles y viento.', 'A veces alcanza.'])(
    'adds a drop cap when the note starts with a Latin letter: %s',
    (note) => {
      expect(render(note).querySelector('.editorial-note.drop-cap')).toBeTruthy();
    },
  );

  it.each([
    '“Comillas” de apertura.',
    '"Comillas" rectas.',
    '«Comillas» angulares.',
    '¿Escuchaste el bajo?',
    '¡Qué entrada!',
    '(Paréntesis) inicial.',
    '— Una raya inicial.',
    '1969 fue el año.',
    '🎧 Con auriculares.',
    'مرحبا بالعالم',
    '夜の歌です。',
    'L’amour toujours.',
    'A. Pérez canta.',
  ])('keeps a plain paragraph for: %s', (note) => {
    expect(render(note).querySelector('.editorial-note')).toBeTruthy();
    expect(render(note).querySelector('.drop-cap')).toBeNull();
  });
});

describe('TrackFeature record', () => {
  it('draws the record behind the cover as decoration with the edition on its label', () => {
    const element = render('');
    const art = element.querySelector('app-record-sleeve.edition-art')!;
    const record = art.querySelector('.record')!;
    expect(record.getAttribute('aria-hidden')).toBe('true');
    expect(record.querySelector('button, a, [tabindex]')).toBeNull();
    expect(record.textContent).toContain('DAYWAVE · EDICIÓN 003');
    expect(record.textContent).toContain('ONE DAY. ONE SONG. ONE WORLD.');
    expect(art.querySelector('app-album-cover.edition-jacket')).toBeTruthy();
    expect(art.classList).not.toContain('playing');
  });

  it('turns the record only while its own song plays', () => {
    const fixture = TestBed.createComponent(TrackFeature);
    fixture.componentRef.setInput('track', {
      date: '2027-01-03',
      title: 'Sample title',
      artist: 'Sample artist',
      album: 'Sample album',
      releaseYear: 2020,
      spotifyUrl: 'https://open.spotify.com/track/xxxxxxxxxxxxxxxxxxxxx1',
    });
    fixture.detectChanges();
    const art = (fixture.nativeElement as HTMLElement).querySelector('app-record-sleeve')!;
    const playback = fixture.debugElement.injector.get(SongPlayback);
    playback.playing.set(true);
    fixture.detectChanges();
    expect(art.classList).toContain('playing');
    playback.playing.set(false);
    fixture.detectChanges();
    expect(art.classList).not.toContain('playing');
  });
});

describe('TrackFeature Spotify attribution', () => {
  afterEach(() => Object.assign(environment, { fixtures: false }));

  it('shows the Spotify logo in its own grid row after the art, never over the artwork', () => {
    Object.assign(environment, { fixtures: false });
    const element = render('');
    const logo = element.querySelector('app-spotify-attribution')!;
    const article = element.querySelector('article')!;
    expect(logo).toBeTruthy();
    expect(logo.classList).toContain('edition-attribution');
    expect(article.classList).toContain('edition-with-attribution');
    expect(logo.parentElement).toBe(article);
    expect(element.querySelector('app-record-sleeve')?.contains(logo)).toBe(false);
    expect(element.querySelector('app-record-sleeve')?.nextElementSibling).toBe(logo);
  });

  it('omits it from the fictitious fixtures, which carry no Spotify content', () => {
    Object.assign(environment, { fixtures: true });
    const element = render('');
    expect(element.querySelector('app-spotify-attribution')).toBeNull();
    expect(element.querySelector('article')?.classList).not.toContain('edition-with-attribution');
  });
});

describe('TrackFeature special edition', () => {
  function renderExtra(): HTMLElement {
    const fixture = TestBed.createComponent(TrackFeature);
    fixture.componentRef.setInput('track', sampleExtra);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows no edition number and names the special edition', () => {
    const element = renderExtra();
    expect(element.querySelector('.edition-folio')).toBeNull();
    expect(element.querySelector('.dateline')?.textContent).toContain('Edición extraordinaria');
    expect(element.querySelector('.dateline')?.textContent).not.toContain('Edición diaria');
    expect(element.querySelector('time')?.getAttribute('datetime')).toBe(sampleExtra.date);
    const record = element.querySelector('.record')!;
    expect(record.textContent).toContain('DAYWAVE · EDICIÓN EXTRAORDINARIA · 1 DE ENERO DE 2027');
    expect(record.textContent).not.toMatch(/EDICIÓN \d{3}/);
    expect(record.textContent).toContain('EXTRA');
    expect(element.querySelector('.editorial-note')?.textContent).toContain(
      sampleExtra.description,
    );
  });

  it('shows the English note and label in English', () => {
    TestBed.overrideProvider(BROWSER_LANGUAGES, { useValue: ['en-US', 'en'] });
    const element = renderExtra();
    expect(element.querySelector('.dateline')?.textContent).toContain('Special edition');
    expect(element.querySelector('.editorial-note')?.textContent).toContain(
      sampleExtra.descriptionEn,
    );
    expect(element.querySelector('.record')?.textContent).toContain('SPECIAL EDITION');
  });
});

describe('TrackFeature title', () => {
  const heading = (title: string) => {
    const fixture = TestBed.createComponent(TrackFeature);
    fixture.componentRef.setInput('track', {
      date: '2027-01-03',
      title,
      artist: 'Sample artist',
      album: 'Sample album',
      releaseYear: 2020,
      spotifyUrl: 'https://open.spotify.com/track/xxxxxxxxxxxxxxxxxxxxx1',
    });
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('h1')!;
  };

  it('is the protagonist and steps down with its length', () => {
    expect(heading('Under the Bridge').classList).toContain('edition-headline');
    expect(heading('Under the Bridge').matches('.mid-title, .long-title')).toBe(false);
    expect(heading('Another Brick in the Wall, Part Two').classList).toContain('mid-title');
    expect(heading('x'.repeat(24)).classList).not.toContain('mid-title');
    expect(heading('x'.repeat(25)).classList).toContain('mid-title');
    expect(heading('x'.repeat(52)).classList).not.toContain('long-title');
    expect(heading('x'.repeat(53)).classList).toContain('long-title');
    // Characters, not UTF-16 units: a title of 24 emoji is not a mid-length one.
    expect(heading('🎧'.repeat(24)).classList).not.toContain('mid-title');
  });

  it('drops the tight tracking for scripts other than Latin', () => {
    expect(heading('Ñandú, acentos & «comillas»').classList).not.toContain('non-latin');
    for (const title of ['夜明けのうた', 'Ансамбль примеров', 'أغنية الصباح', 'Ἀρχή']) {
      expect(heading(title).classList).toContain('non-latin');
    }
  });
});

describe('TrackFeature without Spotify data', () => {
  const id = 'x'.repeat(21) + '2';
  const controller = {
    addListener: vi.fn(),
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

  function renderCurrent(workerRoutes = true) {
    TestBed.overrideProvider(SpotifyPlayers, { useValue: players });
    TestBed.overrideProvider(WORKER_ROUTES, { useValue: workerRoutes });
    const fixture = TestBed.createComponent(TrackFeature);
    fixture.componentRef.setInput('track', sampleTrackWithEditorial);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const open = async () => {
      element.querySelector<HTMLButtonElement>('app-spotify-listen button')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, element, http, open };
  }

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.clearAllMocks();
  });

  it('shows the whole edition and asks nothing until the player opens', () => {
    const { element, http } = renderCurrent();
    expect(element.querySelector('h1')?.textContent).toContain('Test track');
    expect(element.querySelector('.artist')?.textContent).toContain('Test artist');
    expect(element.querySelector('.album')?.textContent).toContain('Test album, 1999');
    expect(element.querySelector('.editorial-note')?.textContent).toContain('Test selection only.');
    const listen = element.querySelector<HTMLAnchorElement>('a.listen')!;
    expect(listen.getAttribute('href')).toBe('/listen/tracks/2027-01-01');
    expect(listen.getAttribute('rel')).toBe('noopener noreferrer');
    expect(element.querySelector('app-spotify-attribution')).toBeTruthy();
    http.expectNone(() => true);
    expect(players.create).not.toHaveBeenCalled();
  });

  it('shows no Spotify link where no Worker serves the origin and no older API sent one', () => {
    const { element } = renderCurrent(false);
    expect(element.querySelector('a.listen')).toBeNull();
    expect(element.querySelector('app-spotify-listen button')).toBeTruthy();
  });

  it('resolves the playback when the player opens and plays it', async () => {
    const { element, http, open } = renderCurrent();
    const opening = open();
    http
      .expectOne((request) => request.url.endsWith('/tracks/2027-01-01/spotify'))
      .flush({ data: { spotifyTrackId: id, spotifyUrl: 'https://open.spotify.com/track/' + id } });
    await opening;
    expect(players.create).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'spotify:track:' + id,
      152,
    );
    expect(element.querySelector('iframe')).toBeTruthy();
  });

  it('keeps the edition and offers a retry when the playback is unavailable', async () => {
    const { fixture, element, http, open } = renderCurrent();
    const opening = open();
    http
      .expectOne(() => true)
      .flush(apiError('PLAYBACK_UNAVAILABLE'), { status: 503, statusText: 'Unavailable' });
    await opening;
    fixture.detectChanges();
    const alert = element.querySelector('.player-unavailable [role="alert"]');
    expect(alert?.textContent).toContain('El reproductor no está disponible ahora');
    expect(players.create).not.toHaveBeenCalled();
    expect(element.querySelector('h1')?.textContent).toContain('Test track');
    expect(element.querySelector('.editorial-note')?.textContent).toContain('Test selection only.');

    element.querySelector<HTMLButtonElement>('.player-unavailable button')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.player-unavailable button')?.textContent).toContain(
      'Reintentando',
    );
    http.expectOne(() => true).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(element.querySelector('.player-unavailable [role="alert"]')).toBeTruthy();

    element.querySelector<HTMLButtonElement>('.player-unavailable button')!.click();
    http
      .expectOne(() => true)
      .flush({ data: { spotifyTrackId: id, spotifyUrl: 'https://open.spotify.com/track/' + id } });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('.player-unavailable')).toBeNull();
    expect(players.create).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'spotify:track:' + id,
      152,
    );
  });

  it('asks again after closing, and keeps nothing in browser storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { fixture, element, http, open } = renderCurrent();
    const playback = {
      data: { spotifyTrackId: id, spotifyUrl: 'https://open.spotify.com/track/' + id },
    };
    let opening = open();
    http.expectOne(() => true).flush(playback);
    await opening;
    element.querySelector<HTMLButtonElement>('app-spotify-listen button')!.click();
    fixture.detectChanges();
    opening = open();
    http.expectOne(() => true).flush(playback);
    await opening;
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
