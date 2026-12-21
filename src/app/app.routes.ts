import type { Routes, UrlMatcher } from '@angular/router';
import { isLanguage } from './core/i18n/i18n';
import type { TitleKey } from './core/i18n/localized-title';

/**
 * `/es/...` and `/en/...` fix the language; the same pages without a prefix use the visitor's
 * language. Both forms share one route, so switching language keeps the page and its state.
 */
const optionalLanguage: UrlMatcher = (segments) => {
  const first = segments[0];
  return first && isLanguage(first.path)
    ? { consumed: [first], posParams: { lang: first } }
    : { consumed: [] };
};

const title = (key: TitleKey) => key;

export const routes: Routes = [
  {
    path: 'privacidad',
    title: title('privacy'),
    data: { lang: 'es' },
    loadComponent: () => import('./pages/privacy-page').then((m) => m.PrivacyPage),
  },
  {
    path: 'privacy',
    title: title('privacy'),
    data: { lang: 'en' },
    loadComponent: () => import('./pages/privacy-page').then((m) => m.PrivacyPage),
  },
  {
    path: 'terminos',
    title: title('terms'),
    data: { lang: 'es' },
    loadComponent: () => import('./pages/terms-page').then((m) => m.TermsPage),
  },
  {
    path: 'terms',
    title: title('terms'),
    data: { lang: 'en' },
    loadComponent: () => import('./pages/terms-page').then((m) => m.TermsPage),
  },
  {
    path: 'datos-de-spotify',
    title: title('spotify'),
    data: { lang: 'es' },
    loadComponent: () => import('./pages/spotify-page').then((m) => m.SpotifyPage),
  },
  {
    path: 'spotify-data',
    title: title('spotify'),
    data: { lang: 'en' },
    loadComponent: () => import('./pages/spotify-page').then((m) => m.SpotifyPage),
  },
  {
    matcher: optionalLanguage,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: title('today'),
        loadComponent: () => import('./pages/track-page').then((m) => m.TrackPage),
      },
      {
        path: 'history',
        title: title('history'),
        loadComponent: () => import('./pages/history-page').then((m) => m.HistoryPage),
      },
      {
        path: 'tracks/:date',
        title: title('edition'),
        loadComponent: () => import('./pages/track-page').then((m) => m.TrackPage),
      },
      {
        path: 'extras/:date/:id',
        title: title('extra'),
        loadComponent: () => import('./pages/extra-page').then((m) => m.ExtraPage),
      },
      {
        path: '**',
        title: title('notFound'),
        loadComponent: () => import('./pages/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
