import { TestBed } from '@angular/core/testing';
import { spanishBrowser } from '../testing/languages';
import { SpotifyAttribution } from './spotify-attribution';

describe('SpotifyAttribution', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [spanishBrowser] }));

  it('draws the full Spotify logo as decoration and names the source for screen readers', () => {
    const fixture = TestBed.createComponent(SpotifyAttribution);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const svg = element.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 823.46 225.25');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    // Icon and wordmark: the wordmark is never shown without the icon.
    expect(svg.querySelectorAll('path').length).toBe(4);
    expect(element.querySelector('.sr-only')?.textContent).toBe('Datos y portadas de Spotify');
    expect(element.querySelector('a, button, [tabindex]')).toBeNull();
  });
});
