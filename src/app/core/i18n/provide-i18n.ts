import {
  inject,
  provideAppInitializer,
  type Provider,
  type EnvironmentProviders,
} from '@angular/core';
import { TitleStrategy } from '@angular/router';
import { I18n } from './i18n';
import { LocalizedTitleStrategy } from './localized-title';

export function provideI18n(): (Provider | EnvironmentProviders)[] {
  return [
    { provide: TitleStrategy, useExisting: LocalizedTitleStrategy },
    provideAppInitializer(() => void inject(I18n)),
  ];
}
