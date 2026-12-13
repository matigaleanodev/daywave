import { TestBed } from '@angular/core/testing';
import { englishBrowser, spanishBrowser } from '../testing/languages';
import { AlbumCover, COVER_RESOLVER, coverSources } from './album-cover';

const resolver = { provide: COVER_RESOLVER, useValue: true };

function create(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(AlbumCover);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function fail(fixture: ReturnType<typeof create>['fixture']) {
  (fixture.nativeElement as HTMLElement).querySelector('img')!.dispatchEvent(new Event('error'));
  fixture.detectChanges();
}

describe('coverSources', () => {
  it('tries the legacy coverUrl first and the Worker route after it', () => {
    expect(coverSources('https://example.com/a.jpg', '2027-01-05', true)).toEqual([
      'https://example.com/a.jpg',
      '/covers/2027-01-05',
    ]);
    expect(coverSources(undefined, '2027-01-05', true)).toEqual(['/covers/2027-01-05']);
  });

  it('builds a route only from a date, and can be switched off', () => {
    expect(coverSources(undefined, '../admin', true)).toEqual([]);
    expect(coverSources(undefined, undefined, true)).toEqual([]);
    expect(coverSources('https://example.com/a.jpg', '2027-01-05', false)).toEqual([
      'https://example.com/a.jpg',
    ]);
  });
});

describe('coverSources for special editions', () => {
  it('uses the special edition route, never the daily route of the same date', () => {
    expect(coverSources(undefined, '2027-01-05', true, 'ext_000000000001')).toEqual([
      '/covers/extras/2027-01-05/ext_000000000001',
    ]);
    expect(
      coverSources('https://example.com/a.jpg', '2027-01-05', true, 'ext_000000000001'),
    ).toEqual(['https://example.com/a.jpg', '/covers/extras/2027-01-05/ext_000000000001']);
  });

  it('builds no route from an unsafe identifier, so the fallback stays', () => {
    expect(coverSources(undefined, '2027-01-05', true, '../../tracks')).toEqual([]);
    expect(coverSources(undefined, '2027-01-05', true, '')).toEqual([]);
  });
});

describe('AlbumCover', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [spanishBrowser, resolver] }));

  it('uses only the coverUrl where no Worker serves the app', () => {
    TestBed.overrideProvider(COVER_RESOLVER, { useValue: false });
    const { fixture, element } = create({
      src: 'https://example.com/a.jpg',
      date: '2027-01-05',
      album: 'Album',
    });
    fail(fixture);
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.fallback')).toBeTruthy();
  });

  it('keeps an accessible fallback and loads a new image after an error', () => {
    const { fixture, element } = create({
      src: 'https://example.com/first.webp',
      album: 'Sample album',
    });
    expect(element.querySelector('img')!.alt).toContain('Sample album');
    fail(fixture);
    expect(element.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain(
      'Portada no disponible',
    );
    fixture.componentRef.setInput('src', 'https://example.com/second.webp');
    fixture.detectChanges();
    expect(element.querySelector('img')?.getAttribute('src')).toBe(
      'https://example.com/second.webp',
    );
  });

  it('resolves through the Worker when there is no coverUrl', () => {
    const { element } = create({ src: undefined, date: '2027-01-05', album: 'Album' });
    const image = element.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/covers/2027-01-05');
    expect(image.getAttribute('width')).toBe('640');
    expect(image.getAttribute('height')).toBe('640');
  });

  it('falls back to the Worker when an old coverUrl fails, then to the sleeve, without retrying', () => {
    const { fixture, element } = create({
      src: 'https://example.com/expired.jpg',
      date: '2027-01-05',
      album: 'Album',
      editionLabel: '005',
      priority: true,
    });
    expect(element.querySelector('img')?.getAttribute('src')).toBe(
      'https://example.com/expired.jpg',
    );
    fail(fixture);
    expect(element.querySelector('img')?.getAttribute('src')).toBe('/covers/2027-01-05');
    fail(fixture);
    const sleeve = element.querySelector('.edition-sleeve')!;
    expect(sleeve.getAttribute('aria-label')).toBe('Portada no disponible');
    expect(sleeve.textContent).toContain('005');
    fixture.detectChanges();
    fixture.detectChanges();
    expect(element.querySelector('img')).toBeNull();
  });

  it('starts over when the edition changes', () => {
    const { fixture, element } = create({ src: undefined, date: '2027-01-05', album: 'Album' });
    fail(fixture);
    expect(element.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('date', '2027-01-06');
    fixture.detectChanges();
    expect(element.querySelector('img')?.getAttribute('src')).toBe('/covers/2027-01-06');
  });

  it('labels the fallback in English too', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [englishBrowser, resolver] });
    const { fixture, element } = create({ src: undefined, date: '2027-01-05', album: 'Album' });
    expect(element.querySelector('img')?.alt).toBe('Cover of Album');
    fail(fixture);
    expect(element.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Cover not available: Album',
    );
  });
});

describe('AlbumCover thumbnails', () => {
  let observers: { callback: IntersectionObserverCallback; disconnected: boolean }[];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly record: (typeof observers)[number];
        constructor(callback: IntersectionObserverCallback) {
          this.record = { callback, disconnected: false };
          observers.push(this.record);
        }
        observe(): void {}
        disconnect(): void {
          this.record.disconnected = true;
        }
      },
    );
    TestBed.configureTestingModule({ providers: [spanishBrowser, resolver] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('requests nothing until the row is near the viewport', async () => {
    const { fixture, element } = create({
      src: undefined,
      date: '2027-01-05',
      album: 'Album',
      thumbnail: true,
    });
    await fixture.whenStable();
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.thumbnail-placeholder')).toBeTruthy();
    expect(observers).toHaveLength(1);

    observers[0]!.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    fixture.detectChanges();
    const image = element.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/covers/2027-01-05');
    expect(image.alt).toBe('');
    expect(observers[0]!.disconnected).toBe(true);

    fail(fixture);
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.thumbnail-placeholder')).toBeTruthy();
  });

  it('shows full covers at once even where thumbnails wait', async () => {
    const { fixture, element } = create({ src: undefined, date: '2027-01-05', album: 'Album' });
    await fixture.whenStable();
    expect(element.querySelector('img')?.getAttribute('src')).toBe('/covers/2027-01-05');
    expect(observers).toHaveLength(0);
  });
});
