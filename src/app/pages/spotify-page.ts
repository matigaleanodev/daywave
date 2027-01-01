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
          Last updated: January 1, 2027 ·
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
          artwork, availability or popularity data, nor Spotify's answers. None of it is kept in its
          database, files or logs. Backups of the database made before its cleanup in December 2026
          may still hold Spotify data from the previous version until they expire or are deleted, no
          later than January 31, 2027.
        </p>
        <p>
          It keeps only its own decisions: which recording of each song it identified and whether
          that recording could be played at its last check, without Spotify identifiers or data. The
          only Spotify references it keeps are those of its own yearly playlists, which Daywave
          created and maintains.
        </p>

        <h2>When it is used</h2>
        <p>
          Daywave looks the song up on Spotify at that moment, using its own editorial data, and
          discards the answer once it has used it:
        </p>
        <ul>
          <li>when an edition shows its album cover, on its page or in the history;</li>
          <li>when you select “Listen on Spotify” or open the player;</li>
          <li>
            when its server checks, before an edition is published, that the song can be played, and
            when it adds past editions to its yearly playlist.
          </li>
        </ul>

        <h2>How long it is kept</h2>
        <ul>
          <li>
            To avoid asking Spotify on every visit, Daywave's server may keep the answer in its
            memory for up to 10 minutes, or up to 2 minutes when Spotify has no clear, playable
            match.
          </li>
          <li>
            The address of an album cover may stay up to 1 hour in the memory and cache of Daywave's
            delivery network, and your browser keeps it no longer than that. The image itself is
            loaded from Spotify's servers: Daywave doesn't keep it, and your browser may keep it
            like any other image on the web.
          </li>
          <li>
            The link to listen on Spotify and the player's song aren't kept by the delivery network
            or your browser: only the server's memory above applies, and the player forgets the song
            when you close it.
          </li>
          <li>
            These are the shortest times that still avoid asking Spotify on every visit: Spotify's
            Developer Terms allow only temporary caching to improve performance.
          </li>
        </ul>

        <h2>The player</h2>
        <p>
          The player is Spotify's official embed, shown without changes, and it loads only if you
          select “Listen here”. Daywave's cards on X use the same official player. What happens from
          then on is explained in the
          <a class="edition-link underline" routerLink="/privacy">privacy policy</a>. Link previews
          of Daywave on social networks show the album cover from Cover Art Archive (MusicBrainz),
          or Daywave's own artwork when there is none, never Spotify covers.
        </p>

        <h2>Notes and editorial data</h2>
        <p>
          The selection, the notes and the editorial data (title, artist, album, year and dates) are
          Daywave's own. They are based on sources independent of Spotify, such as MusicBrainz,
          ListenBrainz and Wikidata.
        </p>

        <h2>If Spotify doesn't respond</h2>
        <p>
          The edition looks the same: title, artist, album, year, note and history stay in view. The
          cover is replaced by Daywave's own artwork, and the player and the Spotify link say that
          they aren't available right now, so you can try again.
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
          Última actualización: 1 de enero de 2027 ·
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
          ni enlaces, portadas, datos de disponibilidad o popularidad, ni las respuestas de Spotify.
          Nada de eso queda en su base de datos, en archivos ni en registros. Las copias de
          seguridad de la base hechas antes de su limpieza de diciembre de 2026 todavía pueden
          conservar datos de Spotify de la versión anterior hasta que venzan o se borren, a más
          tardar el 31 de enero de 2027.
        </p>
        <p>
          Solo conserva sus propias decisiones: qué grabación de cada canción identificó y si esa
          grabación se pudo reproducir en su último control, sin identificadores ni datos de
          Spotify. Las únicas referencias de Spotify que guarda son las de sus propias playlists
          anuales, que Daywave creó y mantiene.
        </p>

        <h2>Cuándo se usan</h2>
        <p>
          Daywave busca la canción en Spotify en ese momento, a partir de sus propios datos
          editoriales, y descarta la respuesta después de usarla:
        </p>
        <ul>
          <li>cuando una edición muestra su portada, en su página o en el historial;</li>
          <li>cuando elegís «Escuchar en Spotify» o abrís el reproductor;</li>
          <li>
            cuando su servidor comprueba, antes de publicar una edición, que la canción se puede
            reproducir, y cuando suma las ediciones pasadas a su playlist anual.
          </li>
        </ul>

        <h2>Cuánto se conservan</h2>
        <ul>
          <li>
            Para no consultar a Spotify en cada visita, el servidor de Daywave puede conservar la
            respuesta en memoria hasta 10 minutos, o hasta 2 minutos si Spotify no tiene una
            coincidencia clara y reproducible.
          </li>
          <li>
            La dirección de una portada puede quedar hasta 1 hora en la memoria y la caché de la red
            de entrega de Daywave, y tu navegador no la conserva más que eso. La imagen se carga
            desde los servidores de Spotify: Daywave no la guarda, y tu navegador puede conservarla
            como cualquier otra imagen de la web.
          </li>
          <li>
            El enlace para escuchar en Spotify y la canción del reproductor no quedan en la red de
            entrega ni en tu navegador: solo aplica la memoria del servidor de arriba, y el
            reproductor olvida la canción al cerrarlo.
          </li>
          <li>
            Son los plazos más cortos que siguen evitando consultar a Spotify en cada visita: los
            términos para desarrolladores de Spotify solo permiten una caché temporal para mejorar
            el rendimiento.
          </li>
        </ul>

        <h2>El reproductor</h2>
        <p>
          El reproductor es el embed oficial de Spotify, sin cambios, y se carga solo si elegís
          «Escuchar acá». Las tarjetas de Daywave en X usan el mismo reproductor oficial. Qué pasa
          desde ese momento se explica en la
          <a class="edition-link underline" routerLink="/privacidad">política de privacidad</a>. Las
          vistas previas de enlaces de Daywave en redes sociales muestran la tapa del disco de Cover
          Art Archive (MusicBrainz), o arte propio si no la hay, nunca portadas de Spotify.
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
          La portada se reemplaza por arte propio de Daywave, y el reproductor y el enlace a Spotify
          avisan que no están disponibles por el momento, así que podés reintentar.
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
