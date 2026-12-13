import { ViewportScroller } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { NavigationEnd, PRIMARY_OUTLET, Router, type UrlTree } from '@angular/router';
import { I18n, isLanguage } from './i18n/i18n';
import type { Track } from './track';

export interface HistoryState {
  readonly status: 'loading' | 'error' | 'ready';
  readonly tracks: readonly Track[];
  readonly nextCursor: string | null;
  readonly addedCount: number | null;
}

interface HistoryOrigin {
  readonly state: HistoryState;
  readonly position: [number, number];
  readonly detailUrl: string;
  readonly historyUrl: UrlTree;
  readonly navigationId: number;
}

@Injectable({ providedIn: 'root' })
export class HistoryReturn {
  private readonly router = inject(Router);
  private readonly scroller = inject(ViewportScroller);
  private readonly i18n = inject(I18n);
  private origin?: HistoryOrigin;
  private restoredHistoryNavigationId?: number;
  private departureState?: HistoryState;
  private departurePosition: [number, number] = [0, 0];

  constructor() {
    const subscription = this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.followLanguageSwitch();
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  detailOriginUrl(): UrlTree | undefined {
    const navigationId = this.router.lastSuccessfulNavigation()?.id;
    return this.origin?.navigationId === navigationId ? this.origin?.historyUrl : undefined;
  }

  capture(state: HistoryState): void {
    this.departureState = state;
    this.departurePosition = this.scroller.getScrollPosition();
  }

  record(date: string): UrlTree | undefined {
    const navigation = this.router.currentNavigation();
    const returningForward =
      navigation?.trigger === 'popstate' &&
      navigation.previousNavigation?.id === this.restoredHistoryNavigationId &&
      navigation.finalUrl?.toString() === this.origin?.detailUrl;
    const state = returningForward
      ? this.departureState
      : (navigation?.extras.info as HistoryState | undefined);
    const historyUrl = navigation?.previousNavigation?.finalUrl;
    const previous = historyUrl?.root.children[PRIMARY_OUTLET]?.segments.map((s) => s.path) ?? [];
    const language = isLanguage(previous[0]) ? previous.shift() : undefined;
    if (
      navigation &&
      historyUrl &&
      previous.length === 1 &&
      previous[0] === 'history' &&
      state?.tracks?.some((track) => track.date === date)
    ) {
      this.origin = {
        state: state.status === 'loading' ? { ...state, status: 'ready' } : state,
        position: this.departurePosition,
        detailUrl: (language ? '/' + language : '') + '/tracks/' + date,
        historyUrl,
        navigationId: navigation.id,
      };
      return historyUrl;
    }
    return undefined;
  }

  /**
   * A language switch on the detail keeps the same page under another prefix: the origin moves with
   * it, so the way back still restores the loaded history, now in the new language.
   */
  private followLanguageSwitch(): void {
    const navigation = this.router.lastSuccessfulNavigation();
    const origin = this.origin;
    if (!origin || !navigation || navigation.previousNavigation?.id !== origin.navigationId) return;
    const segments = navigation.finalUrl?.root.children[PRIMARY_OUTLET]?.segments ?? [];
    const detailUrl = '/' + segments.map((segment) => segment.path).join('/');
    const withoutLanguage = (url: string) => url.replace(/^\/(?:es|en)(?=\/)/, '');
    if (
      detailUrl === origin.detailUrl ||
      withoutLanguage(detailUrl) !== withoutLanguage(origin.detailUrl)
    ) {
      return;
    }
    this.origin = {
      ...origin,
      detailUrl,
      historyUrl: this.i18n.localize(origin.historyUrl),
      navigationId: navigation.id,
    };
  }

  restore(): HistoryOrigin | undefined {
    const navigation = this.router.currentNavigation();
    const previous = navigation?.previousNavigation;
    const origin = this.origin;
    if (
      origin &&
      previous?.id === origin.navigationId &&
      previous.finalUrl?.toString() === origin.detailUrl &&
      (navigation?.extras.info === this || navigation?.trigger === 'popstate')
    ) {
      this.restoredHistoryNavigationId = navigation.id;
      return origin;
    }
    return undefined;
  }
}
