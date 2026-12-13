import { inject, Injectable, Injector } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18n } from './i18n';
import type { Messages } from './messages.es';

export type TitleKey = keyof Messages['titles'];

/** Route titles are keys of the dictionary, written in the language of the address. */
@Injectable({ providedIn: 'root' })
export class LocalizedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  /** Read on use: the router builds this strategy before I18n, which needs the router. */
  private readonly injector = inject(Injector);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const key = this.buildTitle(snapshot) as TitleKey | undefined;
    if (key) this.title.setTitle(this.injector.get(I18n).t().titles[key] ?? key);
  }
}
