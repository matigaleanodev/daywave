import { Component, DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  alternatePaths,
  BROWSER_LANGUAGES,
  browserLanguage,
  I18n,
  languageStorageKey,
} from './i18n';

@Component({ template: '' })
class Blank {}

describe('browserLanguage', () => {
  it.each([
    [['es-AR', 'en'], 'es'],
    [['es'], 'es'],
    [['ES-mx'], 'es'],
    [['fr-FR', 'es-ES', 'en'], 'es'],
    [['en-GB', 'es'], 'en'],
    [['fr-FR', 'de'], 'en'],
    [[], 'en'],
  ] as const)('chooses %j → %s', (preferences, expected) => {
    expect(browserLanguage(preferences)).toBe(expected);
  });
});

describe('I18n', () => {
  const setup = (browser: readonly string[], saved?: string) => {
    if (saved) localStorage.setItem(languageStorageKey, saved);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: BROWSER_LANGUAGES, useValue: browser },
      ],
    });
    return { i18n: TestBed.inject(I18n), router: TestBed.inject(Router) };
  };

  afterEach(() => localStorage.clear());

  it('follows the browser on addresses without a language', async () => {
    const { i18n, router } = setup(['en-US']);
    await router.navigateByUrl('/history');
    expect(i18n.language()).toBe('en');
    expect(i18n.prefixed()).toBe(false);
    expect(TestBed.inject(DOCUMENT).documentElement.lang).toBe('en');
  });

  it('puts the saved choice before the browser', async () => {
    const { i18n, router } = setup(['en-US'], 'es');
    await router.navigateByUrl('/');
    expect(i18n.language()).toBe('es');
    expect(TestBed.inject(DOCUMENT).documentElement.lang).toBe('es-AR');
  });

  it('ignores an unknown saved value', async () => {
    const { i18n, router } = setup(['es-AR'], 'fr');
    await router.navigateByUrl('/');
    expect(i18n.language()).toBe('es');
  });

  it('puts an explicit address before the saved choice and the browser', async () => {
    const { i18n, router } = setup(['es-AR'], 'es');
    await router.navigateByUrl('/en/tracks/2027-01-05');
    expect(i18n.language()).toBe('en');
    expect(i18n.prefixed()).toBe(true);
    await router.navigateByUrl('/es/history');
    expect(i18n.language()).toBe('es');
    await router.navigateByUrl('/privacy');
    expect(i18n.language()).toBe('en');
    expect(i18n.prefixed()).toBe(false);
    await router.navigateByUrl('/terminos');
    expect(i18n.language()).toBe('es');
  });

  it('saves the selector choice for addresses without a language', async () => {
    const { i18n, router } = setup(['es-AR']);
    await router.navigateByUrl('/en/history');
    i18n.choose('en');
    expect(localStorage.getItem(languageStorageKey)).toBe('en');
    await router.navigateByUrl('/history');
    expect(i18n.language()).toBe('en');
  });

  it('keeps internal links in the current language mode', async () => {
    const { i18n, router } = setup(['es-AR']);
    await router.navigateByUrl('/history');
    expect(i18n.link('/')).toBe('/');
    expect(i18n.link('/tracks/2027-01-05')).toBe('/tracks/2027-01-05');
    await router.navigateByUrl('/en/history');
    expect(i18n.link('/')).toBe('/en');
    expect(i18n.link('/tracks/2027-01-05')).toBe('/en/tracks/2027-01-05');
    expect(router.serializeUrl(i18n.localize(router.parseUrl('/es/history?cursor=a#b')))).toBe(
      '/en/history?cursor=a#b',
    );
  });

  it.each([
    ['/', 'en', '/en'],
    ['/', 'es', '/es'],
    ['/history?cursor=abc#playlists', 'en', '/en/history?cursor=abc#playlists'],
    ['/es/tracks/2027-01-05', 'en', '/en/tracks/2027-01-05'],
    ['/en/tracks/2027-01-05', 'es', '/es/tracks/2027-01-05'],
    ['/en', 'en', '/en'],
    ['/privacidad', 'en', '/privacy'],
    ['/privacy', 'en', '/privacy'],
    ['/terms', 'es', '/terminos'],
    ['/datos-de-spotify', 'en', '/spotify-data'],
    ['/spotify-data', 'es', '/datos-de-spotify'],
    ['/no-existe', 'en', '/en/no-existe'],
    ['/constructor', 'es', '/es/constructor'],
    ['/toString', 'en', '/en/toString'],
  ] as const)('switches %s to %s at %s', (url, language, expected) => {
    const { i18n, router } = setup(['es-AR']);
    expect(router.serializeUrl(i18n.switchUrl(router.parseUrl(url), language))).toBe(expected);
  });

  it('lists alternates for every page with x-default on the address without prefix', () => {
    const { router } = setup(['es-AR']);
    expect(alternatePaths(router.parseUrl('/'))).toEqual({
      es: '/es',
      en: '/en',
      'x-default': '/',
    });
    expect(alternatePaths(router.parseUrl('/en/tracks/2027-01-05'))).toEqual({
      es: '/es/tracks/2027-01-05',
      en: '/en/tracks/2027-01-05',
      'x-default': '/tracks/2027-01-05',
    });
    expect(alternatePaths(router.parseUrl('/privacy'))).toEqual({
      en: '/privacy',
      es: '/privacidad',
    });
    expect(alternatePaths(router.parseUrl('/datos-de-spotify'))).toEqual({
      es: '/datos-de-spotify',
      en: '/spotify-data',
    });
  });

  it('formats publication dates in the interface language without moving the day', async () => {
    const { i18n, router } = setup(['es-AR']);
    await router.navigateByUrl('/');
    expect(i18n.formatDate('2027-01-01')).toBe('1 de enero de 2027');
    expect(i18n.formatDate('2027-12-31')).toBe('31 de diciembre de 2027');
    expect(i18n.formatDate('2027-03-01', 'month')).toBe('marzo');
    await router.navigateByUrl('/en');
    expect(i18n.formatDate('2027-01-01')).toBe('January 1, 2027');
    expect(i18n.formatDate('2027-12-31')).toBe('December 31, 2027');
    expect(i18n.formatDate('2027-03-01', 'month')).toBe('March');
  });

  it('translates the page description with the language', async () => {
    const meta = globalThis.document.createElement('meta');
    meta.name = 'description';
    globalThis.document.head.append(meta);
    const { router } = setup(['es-AR']);
    await router.navigateByUrl('/en');
    expect(meta.content).toContain('Daywave shares one song every day');
    await router.navigateByUrl('/es');
    expect(meta.content).toContain('Daywave comparte una canción cada día');
    meta.remove();
  });
});
