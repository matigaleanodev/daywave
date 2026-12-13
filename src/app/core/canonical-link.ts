import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { alternatePaths } from './i18n/i18n';

/**
 * Mantiene una URL canónica por ruta (el origen servido y la ruta, sin query ni fragmento) y sus
 * alternativas por idioma: `/es/...`, `/en/...` y la dirección sin prefijo como `x-default`. El HTML
 * estático no declara ninguna, porque todas las rutas reciben el mismo index.html. Una vista
 * marcada como noindex (404) queda sin URL canónica ni alternativas.
 */
@Injectable({ providedIn: 'root' })
export class CanonicalLink {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);

  constructor() {
    const subscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => this.update(event.urlAfterRedirects));
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  update(url: string): void {
    const head = this.document.head;
    head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((link) => link.remove());
    if (head.querySelector('meta[name="robots"][content~="noindex"]')) {
      head.querySelector('link[rel="canonical"]')?.remove();
      return;
    }
    const origin = this.document.location.origin;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'canonical';
      head.append(link);
    }
    const path = new URL(url, 'https://route.invalid').pathname;
    link.href = origin + path;
    for (const [hreflang, alternate] of Object.entries(
      alternatePaths(this.router.parseUrl(path)),
    )) {
      const element = this.document.createElement('link');
      element.rel = 'alternate';
      element.hreflang = hreflang;
      element.href = origin + alternate;
      head.append(element);
    }
  }
}
