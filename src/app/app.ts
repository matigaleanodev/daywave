import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  signal,
} from '@angular/core';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  type IsActiveMatchOptions,
} from '@angular/router';
import { environment } from '../environments/environment';
import { HistoryReturn } from './core/history-return';
import { I18n, type Language } from './core/i18n/i18n';
import { SocialLinks } from './shared/social-links';

const themeKey = '365-tracks-theme';
type EditionTheme = 'system' | 'light' | 'dark';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, SocialLinks],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  private readonly colorScheme = inject(DOCUMENT).documentElement.style;
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly currentUrl = computed(
    () => this.router.lastSuccessfulNavigation()?.finalUrl ?? this.router.parseUrl('/'),
  );
  protected readonly skipHref = computed(
    () => this.currentUrl().toString().split('#')[0] + '#content',
  );
  protected readonly languages = computed(() =>
    (['es', 'en'] as const).map((language) => ({
      language,
      name: language === 'es' ? 'Español' : 'English',
      url: this.i18n.switchUrl(this.currentUrl(), language),
    })),
  );
  protected readonly navMatch: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  };
  protected readonly historyReturn = inject(HistoryReturn);
  protected readonly fixtures = environment.fixtures;
  private readonly selectedTheme = signal(this.readTheme());
  protected readonly theme = this.selectedTheme.asReadonly();

  protected skipToContent(event: MouseEvent, content: HTMLElement): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    content.scrollIntoView({ block: 'start' });
    content.focus({ preventScroll: true });
  }

  /** Modified clicks open the other language elsewhere, so this tab and the choice stay as they are. */
  protected chooseLanguage(language: Language, event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    this.i18n.choose(language);
  }

  protected changeTheme(value: string): void {
    if (value !== 'system' && value !== 'light' && value !== 'dark') return;
    this.selectedTheme.set(value);
    this.colorScheme.colorScheme = value === 'system' ? '' : value;
    try {
      localStorage.setItem(themeKey, value);
    } catch {
      // The theme remains available for the current page when persistence is blocked.
    }
  }

  private readTheme(): EditionTheme {
    const value = this.colorScheme.colorScheme;
    return value === 'light' || value === 'dark' ? value : 'system';
  }
}
