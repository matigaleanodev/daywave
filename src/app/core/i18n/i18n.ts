import {
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import { PRIMARY_OUTLET, ResolveEnd, Router, type UrlTree } from '@angular/router';
import { filter } from 'rxjs';
import { en } from './messages.en';
import { es, type Messages } from './messages.es';

export type Language = 'es' | 'en';

export const languageStorageKey = 'daywave-language';

const messages: Readonly<Record<Language, Messages>> = { es, en };

/** Legal pages have one address per language and no prefixed variant. */
const legalPages: Readonly<Record<string, { readonly language: Language; readonly pair: string }>> =
  {
    privacidad: { language: 'es', pair: 'privacy' },
    privacy: { language: 'en', pair: 'privacidad' },
    terminos: { language: 'es', pair: 'terms' },
    terms: { language: 'en', pair: 'terminos' },
    'datos-de-spotify': { language: 'es', pair: 'spotify-data' },
    'spotify-data': { language: 'en', pair: 'datos-de-spotify' },
  };

/** The legal page an address with exactly these segments opens, if any. */
function legalPage(segments: readonly string[]) {
  const [first] = segments;
  return segments.length === 1 && Object.hasOwn(legalPages, first!)
    ? legalPages[first!]
    : undefined;
}

/** The visitor's languages in order of preference, as the browser reports them. */
export const BROWSER_LANGUAGES = new InjectionToken<readonly string[]>('BROWSER_LANGUAGES', {
  providedIn: 'root',
  factory: () => {
    const navigator = inject(DOCUMENT).defaultView?.navigator;
    if (navigator?.languages?.length) return navigator.languages;
    return navigator?.language ? [navigator.language] : [];
  },
});

export function isLanguage(value: unknown): value is Language {
  return value === 'es' || value === 'en';
}

/** Spanish for a browser that prefers Spanish over English, English for every other one. */
export function browserLanguage(preferences: readonly string[]): Language {
  for (const tag of preferences) {
    const primary = tag.trim().toLowerCase().split('-')[0];
    if (isLanguage(primary)) return primary;
  }
  return 'en';
}

interface UrlLanguage {
  /** Language fixed by the address, or null when the address leaves it to the visitor. */
  readonly language: Language | null;
  /** True for `/es/...` and `/en/...`: links stay inside that language. */
  readonly prefixed: boolean;
}

function segmentsOf(tree: UrlTree): string[] {
  return tree.root.children[PRIMARY_OUTLET]?.segments.map((segment) => segment.path) ?? [];
}

function urlLanguage(tree: UrlTree): UrlLanguage {
  const segments = segmentsOf(tree);
  const first = segments[0];
  if (isLanguage(first)) return { language: first, prefixed: true };
  const legal = legalPage(segments);
  return { language: legal?.language ?? null, prefixed: false };
}

/**
 * Language of the interface. Precedence: the address (`/es`, `/en` or a legal page), then the
 * choice saved with the selector, then the browser's languages.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly preference = signal(
    this.savedPreference() ?? browserLanguage(inject(BROWSER_LANGUAGES)),
  );
  private readonly address = signal(
    urlLanguage(
      this.router.currentNavigation()?.finalUrl ??
        this.router.parseUrl(this.document.location.pathname),
    ),
  );
  readonly language = computed(() => this.address().language ?? this.preference());
  readonly prefixed = computed(() => this.address().prefixed);
  readonly t = computed(() => messages[this.language()]);
  private readonly formats = new Map<string, Intl.DateTimeFormat>();

  constructor() {
    this.apply();
    const subscription = this.router.events
      .pipe(filter((event) => event instanceof ResolveEnd))
      .subscribe((event) => {
        this.address.set(urlLanguage(this.router.parseUrl(event.urlAfterRedirects)));
        this.apply();
      });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** An internal path in the current language mode: `/history` or `/en/history`. */
  link(path: string): string {
    if (!this.prefixed()) return path;
    return '/' + this.language() + (path === '/' ? '' : path);
  }

  /** The same address in the current language mode, keeping its query and fragment. */
  localize(url: UrlTree): UrlTree {
    const segments = segmentsOf(url);
    if (isLanguage(segments[0])) segments.shift();
    return this.router.createUrlTree(
      ['/', ...(this.prefixed() ? [this.language()] : []), ...segments],
      { queryParams: url.queryParams, fragment: url.fragment ?? undefined },
    );
  }

  /** Where the selector leads: the current page in `language`, with its query and fragment. */
  switchUrl(url: UrlTree, language: Language): UrlTree {
    const segments = segmentsOf(url);
    const legal = legalPage(segments);
    const target = legal
      ? [legal.language === language ? segments[0]! : legal.pair]
      : [language, ...(isLanguage(segments[0]) ? segments.slice(1) : segments)];
    return this.router.createUrlTree(['/', ...target], {
      queryParams: url.queryParams,
      fragment: url.fragment ?? undefined,
    });
  }

  /** Saves the selector's choice for addresses that do not fix a language. */
  choose(language: Language): void {
    this.preference.set(language);
    this.apply();
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch {
      // The choice still applies through the address when storage is blocked.
    }
  }

  /** Published date (`YYYY-MM-DD`) in the interface language. */
  formatDate(date: string, style: 'long' | 'month' = 'long'): string {
    const locale = this.t().locale;
    const key = locale + ':' + style;
    let format = this.formats.get(key);
    if (!format) {
      format = new Intl.DateTimeFormat(
        locale,
        style === 'long'
          ? { dateStyle: 'long', timeZone: 'UTC' }
          : { month: 'long', timeZone: 'UTC' },
      );
      this.formats.set(key, format);
    }
    return format.format(new Date(date.slice(0, 10) + 'T00:00:00Z'));
  }

  private apply(): void {
    const root = this.document.documentElement;
    const locale = this.t().locale;
    if (root.lang !== locale) root.lang = locale;
    this.document.head
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', this.t().meta.description);
  }

  private savedPreference(): Language | null {
    try {
      const value = localStorage.getItem(languageStorageKey);
      return isLanguage(value) ? value : null;
    } catch {
      return null;
    }
  }
}

/** Language-neutral alternates of a page, for `hreflang` links and the Worker. */
export function alternatePaths(url: UrlTree): Partial<Record<Language | 'x-default', string>> {
  const segments = segmentsOf(url);
  const legal = legalPage(segments);
  if (legal) {
    return {
      [legal.language]: '/' + segments[0],
      [legal.language === 'es' ? 'en' : 'es']: '/' + legal.pair,
    };
  }
  const rest = isLanguage(segments[0]) ? segments.slice(1) : segments;
  const path = rest.length ? '/' + rest.join('/') : '';
  return { es: '/es' + path, en: '/en' + path, 'x-default': path || '/' };
}
