import type { Provider } from '@angular/core';
import { BROWSER_LANGUAGES } from '../core/i18n/i18n';

/** jsdom reports an English browser; most specs describe a visitor whose browser is in Spanish. */
export const spanishBrowser: Provider = { provide: BROWSER_LANGUAGES, useValue: ['es-AR', 'es'] };

export const englishBrowser: Provider = { provide: BROWSER_LANGUAGES, useValue: ['en-US', 'en'] };
