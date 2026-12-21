import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';
import { I18n, type Language } from '../core/i18n/i18n';
import { listenHref, PlaybackApi, WORKER_ROUTES } from '../core/playback-api';
import { type Edition, isExtra } from '../core/track';
import { AlbumCover } from './album-cover';
import { RecordSleeve } from './record-sleeve';
import { SpotifyListen } from './spotify-listen';
import { SpotifyAttribution } from './spotify-attribution';
import { SongPlayback } from './spotify-playback';

const editionStart = Date.UTC(2027, 0, 1);
const millisecondsPerDay = 86_400_000;

@Component({
  selector: 'app-track-feature',
  imports: [AlbumCover, RecordSleeve, SpotifyAttribution, SpotifyListen],
  providers: [SongPlayback],
  templateUrl: './track-feature.html',
  styleUrl: './track-feature.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrackFeature {
  /** A daily edition or a special one; a special edition has no number. */
  readonly track = input.required<Edition>();
  protected readonly fixtures = environment.fixtures;
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly playback = inject(SongPlayback);
  protected readonly extra = computed(() => {
    const edition = this.track();
    return isExtra(edition) ? edition : null;
  });
  protected readonly folio = computed(() => {
    const date = this.track().date;
    if (this.extra() || !date.startsWith('2027-')) return null;
    return String((Date.parse(date) - editionStart) / millisecondsPerDay + 1).padStart(3, '0');
  });
  /**
   * The title is the protagonist, so its size steps down with its length instead of letting a long
   * title fill the screen. Characters, not words: a title in a script without spaces wraps anywhere.
   */
  protected readonly titleSize = computed((): 'display' | 'mid' | 'long' => {
    const length = [...this.track().title].length;
    return length > 52 ? 'long' : length > 24 ? 'mid' : 'display';
  });
  /** Tracking is tuned for Latin capitals: joined and Asian scripts keep their natural spacing. */
  protected readonly nonLatin = computed(() =>
    /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(this.track().title),
  );
  private readonly playbackApi = inject(PlaybackApi);
  private readonly workerRoutes = inject(WORKER_ROUTES);
  /** "Listen on Spotify": the Worker resolves the edition's link at the moment of the click. */
  protected readonly listenHref = computed(() => listenHref(this.track(), this.workerRoutes));
  /**
   * The player asks for the edition's playback only when it opens; one loader per edition, so a
   * new edition closes the player and never reuses the previous song.
   */
  protected readonly playbackLoader = computed(() => {
    const edition = this.track();
    return () =>
      this.playbackApi
        .resolve(edition)
        .pipe(map(({ spotifyTrackId }) => `spotify:track:${spotifyTrackId}`));
  });
  /**
   * The note in the interface language, or the other one when it has no translation. Nothing is
   * translated here: a note only exists in the languages the API sends.
   */
  protected readonly note = computed((): { text: string; language: Language } | null => {
    const { description, descriptionEn } = this.track();
    const notes: Record<Language, string | undefined> = {
      es: description?.trim(),
      en: descriptionEn?.trim(),
    };
    const preferred = this.i18n.language();
    const fallback: Language = preferred === 'es' ? 'en' : 'es';
    const language = notes[preferred] ? preferred : notes[fallback] ? fallback : null;
    return language ? { text: notes[language]!, language } : null;
  });
  /** The note's language when it differs from the interface, so assistive tech reads it right. */
  protected readonly noteLanguage = computed(() => {
    const language = this.note()?.language;
    return language && language !== this.i18n.language() ? language : null;
  });
  protected readonly date = computed(() => this.i18n.formatDate(this.track().date));
  protected readonly sleeveLabel = computed(() => {
    const folio = this.folio();
    const text = this.t().edition;
    return (
      'DAYWAVE · ' +
      (this.extra() ? text.sleeveExtra : folio ? text.sleeveEdition(folio) : '') +
      this.date().toLocaleUpperCase(this.t().locale) +
      ' · '
    );
  });
  protected readonly paragraphs = computed(() => {
    const note = this.note()?.text;
    return note
      ? note
          .split(/\r?\n[^\S\r\n]*\r?\n+/)
          .map((part) => part.trim())
          .filter(Boolean)
      : [];
  });
  /**
   * Only a Latin letter gets a drop cap: `::first-letter` would also enlarge opening punctuation
   * (quotes, ¿, ¡), split a number or break joined and right-to-left scripts.
   */
  protected readonly dropCap = computed(() =>
    /^(?=\p{Script=Latin})\p{L}\p{M}*(?![\p{M}\p{P}])/u.test(this.paragraphs()[0] ?? ''),
  );
}
