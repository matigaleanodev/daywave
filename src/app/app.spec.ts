import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DOCUMENT, type Provider } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { CanonicalLink } from './core/canonical-link';
import { languageStorageKey } from './core/i18n/i18n';
import { provideI18n } from './core/i18n/provide-i18n';
import type { Track } from './core/track';
import { englishBrowser, spanishBrowser } from './testing/languages';
import { apiError, sampleTrack } from './testing/sample-track';

const officialProfiles = [
  ['X', 'https://x.com/daywave365'],
  ['Instagram', 'https://www.instagram.com/daywave365/'],
  ['Threads', 'https://www.threads.com/@daywave365'],
  ['Facebook', 'https://www.facebook.com/profile.php?id=61597356305668'],
];

const spanishNote = 'Una guitarra que abre la mañana.';
const englishNote = 'A guitar that opens the morning.';

describe('Bilingual shell', () => {
  let fixture: ComponentFixture<App>;
  let router: Router;
  let http: HttpTestingController;
  let document: Document;
  const element = () => fixture.nativeElement as HTMLElement;
  const query = <T extends Element = HTMLElement>(selector: string) =>
    element().querySelector<T>(selector);
  const heading = () => query('main h1')?.textContent?.trim();
  const noteParagraphs = () =>
    Array.from(element().querySelectorAll<HTMLParagraphElement>('.editorial-note p'));
  const languageLink = (code: string) =>
    query<HTMLAnchorElement>(`.language-switch a[hreflang="${code}"]`);

  const setup = async (browser: Provider, url: string, now = '2027-01-05T17:00:00Z') => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18n(),
        browser,
      ],
    });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    document = TestBed.inject(DOCUMENT);
    TestBed.inject(CanonicalLink);
    fixture = TestBed.createComponent(App);
    await navigate(url);
  };
  const navigate = async (url: string) => {
    await router.navigateByUrl(url);
    await settle();
  };
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const flushDetail = async (date: string, track: Partial<Track>) => {
    http
      .expectOne((req) => req.url.endsWith('/tracks/' + date))
      .flush({ data: { ...sampleTrack, date, ...track } });
    await settle();
  };

  /** The history also asks for the special editions; these specs have none. */
  function flushExtras(data: readonly unknown[] = []): void {
    http
      .expectOne((req) => req.url.endsWith('/extras'))
      .flush({ data, pagination: { limit: 100, nextCursor: null } });
  }

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('opens an English address in English whatever the browser says', async () => {
    await setup(spanishBrowser, '/en/history');
    http
      .expectOne((req) => req.url.endsWith('/tracks'))
      .flush({
        data: [sampleTrack],
        pagination: { limit: 30, nextCursor: null },
      });
    flushExtras();
    await settle();

    expect(heading()).toBe('History');
    expect(document.documentElement.lang).toBe('en');
    expect(TestBed.inject(Title).getTitle()).toBe('History · Daywave');
    expect(query('header nav')?.getAttribute('aria-label')).toBe('Main navigation');
    expect(query('main time .sr-only')?.textContent).toBe('January 1, 2027');
    expect(languageLink('en')?.getAttribute('aria-current')).toBe('true');
    expect(languageLink('es')?.getAttribute('aria-current')).toBeNull();
    expect(languageLink('es')?.getAttribute('href')).toBe('/es/history');
    expect(query<HTMLAnchorElement>('main a[href="/en/tracks/2027-01-01"]')).toBeTruthy();
  });

  it('opens a Spanish address in Spanish for an English browser', async () => {
    await setup(englishBrowser, '/es/tracks/2027-01-02');
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    expect(document.documentElement.lang).toBe('es-AR');
    expect(query('.dateline')?.textContent).toContain('Edición diaria');
    expect(query('.dateline time')?.textContent?.trim()).toBe('2 de enero de 2027');
    expect(noteParagraphs().map((p) => p.textContent)).toEqual([spanishNote]);
    expect(noteParagraphs()[0]?.parentElement?.getAttribute('lang')).toBeNull();
  });

  it('follows the browser, then the saved choice, on addresses without a language', async () => {
    await setup(englishBrowser, '/tracks/2027-01-02');
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    expect(query('.dateline')?.textContent).toContain('Daily edition');
    expect(noteParagraphs()[0]?.textContent).toBe(englishNote);
    expect(languageLink('en')?.getAttribute('href')).toBe('/en/tracks/2027-01-02');

    localStorage.setItem(languageStorageKey, 'es');
    TestBed.resetTestingModule();
    await setup(englishBrowser, '/tracks/2027-01-02');
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    expect(query('.dateline')?.textContent).toContain('Edición diaria');
  });

  it('switches language on the same page without reloading it and saves the choice', async () => {
    await setup(spanishBrowser, '/tracks/2027-01-02?ref=x#nota');
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    const page = query('app-track-page');
    expect(languageLink('en')?.getAttribute('href')).toBe('/en/tracks/2027-01-02?ref=x#nota');

    languageLink('en')?.click();
    await settle();

    expect(router.url).toBe('/en/tracks/2027-01-02?ref=x#nota');
    http.expectNone(() => true);
    expect(query('app-track-page')).toBe(page);
    expect(heading()).toBe(sampleTrack.title);
    expect(noteParagraphs()[0]?.textContent).toBe(englishNote);
    expect(query('.dateline time')?.textContent?.trim()).toBe('January 2, 2027');
    expect(query('[data-folio]')?.textContent).toContain('002');
    expect(document.documentElement.lang).toBe('en');
    expect(TestBed.inject(Title).getTitle()).toBe('Song of the day · Daywave');
    expect(localStorage.getItem(languageStorageKey)).toBe('en');
    expect(query('.edition-back a')?.getAttribute('href')).toBe('/en/history');

    languageLink('es')?.click();
    await settle();
    expect(router.url).toBe('/es/tracks/2027-01-02?ref=x#nota');
    expect(noteParagraphs()[0]?.textContent).toBe(spanishNote);
    expect(localStorage.getItem(languageStorageKey)).toBe('es');
  });

  it('keeps the way back to the loaded history after switching language on its detail', async () => {
    await setup(spanishBrowser, '/es/history');
    const later = { ...sampleTrack, date: '2027-01-02' };
    http
      .expectOne((req) => req.url.endsWith('/tracks'))
      .flush({ data: [later, sampleTrack], pagination: { limit: 30, nextCursor: null } });
    flushExtras();
    await settle();
    query<HTMLAnchorElement>('main a[href="/es/tracks/2027-01-02"]')?.click();
    await settle();
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    expect(query('.edition-back a')?.textContent).toContain('Volver al historial');

    languageLink('en')?.click();
    await settle();
    expect(query('.edition-back a')?.textContent).toContain('Back to history');
    expect(query('.edition-back a')?.getAttribute('href')).toBe('/en/history');

    query<HTMLAnchorElement>('.edition-back a')?.click();
    await settle();
    expect(router.url).toBe('/en/history');
    expect(heading()).toBe('History');
    http.expectNone((req) => req.url.endsWith('/tracks') || req.url.includes('/extras'));
    expect(query('main a[href="/en/tracks/2027-01-02"]')).toBeTruthy();
  });

  it('keeps the current tab and the saved choice on a modified click of the selector', async () => {
    await setup(spanishBrowser, '/tracks/2027-01-02');
    await flushDetail('2027-01-02', { description: spanishNote, descriptionEn: englishNote });
    languageLink('en')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
    );
    await settle();
    expect(router.url).toBe('/tracks/2027-01-02');
    expect(localStorage.getItem(languageStorageKey)).toBeNull();
    expect(noteParagraphs()[0]?.textContent).toBe(spanishNote);
  });

  it('shows the note that exists and marks its language when it is not the interface one', async () => {
    await setup(spanishBrowser, '/en/tracks/2027-01-02');
    await flushDetail('2027-01-02', { description: spanishNote });
    expect(noteParagraphs()[0]?.textContent).toBe(spanishNote);
    expect(noteParagraphs()[0]?.parentElement?.getAttribute('lang')).toBe('es');
    expect(query('.editorial-note h2')?.textContent?.trim()).toBe('Why this song');

    await navigate('/es/tracks/2027-01-03');
    await flushDetail('2027-01-03', { descriptionEn: englishNote });
    expect(noteParagraphs()[0]?.textContent).toBe(englishNote);
    expect(noteParagraphs()[0]?.parentElement?.getAttribute('lang')).toBe('en');

    await navigate('/es/tracks/2027-01-04');
    await flushDetail('2027-01-04', { description: '  ', descriptionEn: '' });
    expect(query('.editorial-note')).toBeNull();
  });

  it('keeps working with the deployed API, which sends no English note for today', async () => {
    await setup(spanishBrowser, '/en');
    const today = http.expectOne((req) => req.url.endsWith('/today'));
    expect(today.request.params.keys()).toEqual(['timezone']);
    today.flush({ data: { ...sampleTrack, date: '2027-01-05', description: spanishNote } });
    await settle();
    expect(noteParagraphs()[0]?.textContent).toBe(spanishNote);
    expect(noteParagraphs()[0]?.parentElement?.getAttribute('lang')).toBe('es');
  });

  it('requests the same edition in both languages', async () => {
    await setup(spanishBrowser, '/es');
    const spanish = http.expectOne((req) => req.url.endsWith('/today'));
    spanish.flush(apiError('TRACK_NOT_FOUND'), { status: 404, statusText: 'Not Found' });
    await settle();
    expect(heading()).toBe('Todavía no hay canción de hoy');

    await navigate('/en');
    await settle();
    expect(heading()).toBe("There's no song for today yet");
    http.expectNone((req) => req.url.endsWith('/today'));
  });

  it('links the official profiles in order, in a new tab and with accessible names', async () => {
    await setup(spanishBrowser, '/es/history');
    http
      .expectOne((req) => req.url.endsWith('/tracks'))
      .flush({
        data: [],
        pagination: { limit: 30, nextCursor: null },
      });
    flushExtras();
    await settle();
    const links = () =>
      Array.from(element().querySelectorAll<HTMLAnchorElement>('footer .social-link'));

    expect(links().map((link) => link.href)).toEqual(officialProfiles.map(([, url]) => url));
    for (const link of links()) {
      expect(link.target).toBe('_blank');
      expect(link.rel.split(' ').sort()).toEqual(['noopener', 'noreferrer']);
      expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(link.textContent?.trim()).toBe('');
    }
    expect(links().map((link) => link.getAttribute('aria-label'))).toEqual(
      officialProfiles.map(([name]) => `Daywave en ${name} (se abre en otra pestaña)`),
    );
    expect(query('footer ul')?.getAttribute('aria-label')).toBe('Daywave en redes');

    languageLink('en')?.click();
    await settle();
    expect(links().map((link) => link.getAttribute('aria-label'))).toEqual(
      officialProfiles.map(([name]) => `Daywave on ${name} (opens in a new tab)`),
    );
    http.expectNone((req) => !req.url.includes('/tracks'));
  });

  it('shows only the legal pages of the interface language in the footer', async () => {
    const legal = () =>
      Array.from(
        element().querySelectorAll<HTMLAnchorElement>('footer .footer-links a'),
        (link) => [link.textContent?.trim(), link.getAttribute('href')],
      );

    await setup(spanishBrowser, '/es/history');
    http
      .expectOne((req) => req.url.endsWith('/tracks'))
      .flush({
        data: [],
        pagination: { limit: 30, nextCursor: null },
      });
    flushExtras();
    await settle();
    expect(legal()).toEqual([
      ['Privacidad', '/privacidad'],
      ['Términos', '/terminos'],
      ['Datos de Spotify', '/datos-de-spotify'],
    ]);

    languageLink('en')?.click();
    await settle();
    expect(legal()).toEqual([
      ['Privacy Policy', '/privacy'],
      ['Terms', '/terms'],
      ['Spotify data', '/spotify-data'],
    ]);
    http.expectNone((req) => !req.url.includes('/tracks'));
  });

  it('keeps the selector and the profiles on the prelaunch page', async () => {
    await setup(englishBrowser, '/', '2026-12-20T12:00:00Z');
    http.expectNone((req) => req.url.endsWith('/today'));
    expect(heading()).toBe('One song shared every day.');
    expect(query('main time')?.textContent).toBe('Launching January 1, 2027');
    expect(element().querySelectorAll('.language-switch a').length).toBe(2);
    expect(element().querySelectorAll('footer .social-link').length).toBe(4);

    languageLink('es')?.click();
    await settle();
    expect(router.url).toBe('/es');
    expect(heading()).toBe('Una canción compartida cada día.');
    http.expectNone((req) => req.url.endsWith('/today'));
  });

  it('translates the not-found page and keeps it out of the index', async () => {
    await setup(spanishBrowser, '/en/no-such-page');
    expect(heading()).toBe("We couldn't find this page");
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelectorAll('link[rel="alternate"][hreflang]').length).toBe(0);
    expect(query<HTMLAnchorElement>('main a')?.getAttribute('href')).toBe('/en');
  });

  it('declares the canonical address and the alternates of each language', async () => {
    await setup(spanishBrowser, '/en/tracks/2027-01-02?ref=x');
    await flushDetail('2027-01-02', {});
    const origin = document.location.origin;
    const alternates = Object.fromEntries(
      Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="alternate"]'), (l) => [
        l.hreflang,
        l.href,
      ]),
    );
    expect(document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href).toBe(
      `${origin}/en/tracks/2027-01-02`,
    );
    expect(alternates).toEqual({
      es: `${origin}/es/tracks/2027-01-02`,
      en: `${origin}/en/tracks/2027-01-02`,
      'x-default': `${origin}/tracks/2027-01-02`,
    });
  });

  it('switches a legal page to its counterpart', async () => {
    await setup(spanishBrowser, '/privacidad');
    expect(languageLink('en')?.getAttribute('href')).toBe('/privacy');
    languageLink('en')?.click();
    await settle();
    expect(router.url).toBe('/privacy');
    expect(document.documentElement.lang).toBe('en');
    expect(TestBed.inject(Title).getTitle()).toBe('Privacy policy · Daywave');
  });
});
