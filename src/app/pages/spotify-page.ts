import type { ElementRef } from '@angular/core';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

/**
 * Cómo usa Daywave los datos de Spotify, en español (/datos-de-spotify) e inglés (/spotify-data).
 * Describe solo lo que el código y la infraestructura hacen hoy; actualizarla junto con cualquier
 * cambio en cómo se resuelven, guardan o muestran esos datos. Misma estructura que la privacidad.
 */
@Component({
  selector: 'app-spotify-page',
  imports: [RouterLink],
  host: { '[attr.lang]': 'english ? "en" : null' },
  template: `
    <article class="edition-rule max-w-[60rem]" aria-labelledby="spotify-title">
      @if (english) {
        <p class="legal-meta">
          Last updated: December 20, 2026 ·
          <a class="edition-link underline" routerLink="/datos-de-spotify" hreflang="es" lang="es"
            >Leer en español</a
          >
        </p>
        <h1 #heading id="spotify-title" class="edition-title" tabindex="-1">Spotify data</h1>
        <p>
          Daywave uses Spotify so you can listen to each edition. This page explains, in plain
          words, what Daywave does with the data that comes from Spotify.
        </p>

        <h2>What Daywave doesn't keep</h2>
        <p>
          Daywave doesn't store Spotify data: no song, artist or album identifiers, links, album
          artwork, availability or popularity. None of it is kept in its database, files or logs.
        </p>

        <h2>When it is used</h2>
        <p>
          When you open an edition, “Listen on Spotify” or the player, Daywave looks the song up on
          Spotify at that moment, using its own editorial data, and discards the answer once it has
          used it.
        </p>
        <ul>
          <li>
            To avoid asking Spotify on every visit, Daywave's server may keep that answer in its
            memory for a short time, up to 60 minutes.
          </li>
          <li>Album artwork may stay up to 24 hours in the cache of Daywave's delivery network.</li>
          <li>
            Both limits follow Spotify's Developer Terms on temporary caching. Your browser may keep
            an album cover like any other image on the web.
          </li>
        </ul>

        <h2>The player</h2>
        <p>
          The player is Spotify's official embed, shown without changes, and it loads only if you
          select “Listen here”. What happens from then on is explained in the
          <a class="edition-link underline" routerLink="/privacy">privacy policy</a>.
        </p>

        <h2>Notes and editorial data</h2>
        <p>
          The selection, the notes and the editorial data (title, artist, album, year and dates) are
          Daywave's own. They are based on sources independent of Spotify, such as MusicBrainz,
          ListenBrainz and Wikidata.
        </p>

        <h2>If Spotify doesn't respond</h2>
        <p>
          The edition looks the same: title, artist, album, year, note and history stay in view.
          Only the player and the Spotify link say that they aren't available right now, and you can
          try again.
        </p>

        <h2>Contact</h2>
        <p>
          Daywave is not affiliated with, sponsored or endorsed by Spotify. For questions about this
          page, write to
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. See also the <a class="edition-link underline" routerLink="/terms">terms of use</a>.
        </p>
      } @else {
        <p class="legal-meta">
          Última actualización: 20 de diciembre de 2026 ·
          <a class="edition-link underline" routerLink="/spotify-data" hreflang="en" lang="en"
            >Read in English</a
          >
        </p>
        <h1 #heading id="spotify-title" class="edition-title" tabindex="-1">Datos de Spotify</h1>
        <p>
          Daywave usa Spotify para que puedas escuchar cada edición. Esta página explica, en
          palabras simples, qué hace Daywave con los datos que vienen de Spotify.
        </p>

        <h2>Qué no guarda Daywave</h2>
        <p>
          Daywave no guarda datos de Spotify: ni identificadores de canciones, artistas o álbumes,
          ni enlaces, portadas, disponibilidad o popularidad. Nada de eso queda en su base de datos,
          en archivos ni en registros.
        </p>

        <h2>Cuándo se usan</h2>
        <p>
          Cuando abrís una edición, «Escuchar en Spotify» o el reproductor, Daywave busca la canción
          en Spotify en ese momento, a partir de sus propios datos editoriales, y descarta la
          respuesta después de usarla.
        </p>
        <ul>
          <li>
            Para no consultar a Spotify en cada visita, el servidor de Daywave puede conservar esa
            respuesta en memoria por un tiempo corto, hasta 60 minutos.
          </li>
          <li>Las portadas pueden quedar hasta 24 horas en la caché de la red de entrega.</li>
          <li>
            Los dos límites siguen los términos para desarrolladores de Spotify sobre caché
            temporal. Tu navegador puede conservar una portada como cualquier otra imagen de la web.
          </li>
        </ul>

        <h2>El reproductor</h2>
        <p>
          El reproductor es el embed oficial de Spotify, sin cambios, y se carga solo si elegís
          «Escuchar acá». Qué pasa desde ese momento se explica en la
          <a class="edition-link underline" routerLink="/privacidad">política de privacidad</a>.
        </p>

        <h2>Notas y datos editoriales</h2>
        <p>
          La selección, las notas y los datos editoriales (título, artista, álbum, año y fechas) son
          propios de Daywave. Se basan en fuentes independientes de Spotify, como MusicBrainz,
          ListenBrainz y Wikidata.
        </p>

        <h2>Si Spotify no responde</h2>
        <p>
          La edición se ve igual: título, artista, álbum, año, nota e historial siguen a la vista.
          Solo el reproductor y el enlace a Spotify avisan que no están disponibles por el momento,
          y podés reintentar.
        </p>

        <h2>Contacto</h2>
        <p>
          Daywave no está afiliado a Spotify ni cuenta con su patrocinio o aval. Para consultas
          sobre esta página, escribí a
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. Ver también los
          <a class="edition-link underline" routerLink="/terminos">términos de uso</a>.
        </p>
      }
    </article>
  `,
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpotifyPage {
  protected readonly english = inject(ActivatedRoute).snapshot.data['lang'] === 'en';
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');

  constructor() {
    afterNextRender({ write: () => this.heading().nativeElement.focus({ preventScroll: true }) });
  }
}
