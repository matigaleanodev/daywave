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
 * Términos de uso en español (/terminos) e inglés (/terms), exigidos por los Widget Terms de
 * Spotify junto con la política de privacidad. Misma estructura y estilos que esa página.
 */
@Component({
  selector: 'app-terms-page',
  imports: [RouterLink],
  host: { '[attr.lang]': 'english ? "en" : null' },
  template: `
    <article class="edition-rule max-w-[60rem]" aria-labelledby="terms-title">
      @if (english) {
        <p class="legal-meta">
          Last updated: November 28, 2026 ·
          <a class="edition-link underline" routerLink="/terminos" hreflang="es" lang="es"
            >Leer en español</a
          >
        </p>
        <h1 #heading id="terms-title" class="edition-title" tabindex="-1">Terms of use</h1>
        <p>
          Daywave is a free personal project by Matías Galeano that shares one song a day at
          daywave.club. By using Daywave you accept these terms and the
          <a class="edition-link underline" routerLink="/privacy">privacy policy</a>. If you don't
          agree, please don't use the site.
        </p>

        <h2>The service</h2>
        <ul>
          <li>Daywave needs no account and is offered without charge.</li>
          <li>
            Each day's song is an editorial choice. Daywave may change, pause or end the service, or
            any part of it, at any time, and does not guarantee that it will always be available or
            free of errors.
          </li>
        </ul>

        <h2>Spotify content</h2>
        <ul>
          <li>
            Songs, album artwork, players and playlists come from Spotify and belong to Spotify and
            its rights holders. The player is Spotify's official embed, shown without changes.
          </li>
          <li>
            Listening through the player or on Spotify is subject to the
            <a
              class="edition-link underline"
              href="https://www.spotify.com/legal/end-user-agreement/"
              target="_blank"
              rel="noopener noreferrer"
              >Spotify Terms of Use<span class="sr-only"> (opens in a new tab)</span></a
            >. How much of each song plays depends on Spotify and on whether you're signed in.
          </li>
          <li>
            Daywave is not affiliated with, sponsored or endorsed by Spotify. Spotify is a trademark
            of Spotify AB.
          </li>
          <li>Don't download, record or redistribute Spotify content through Daywave.</li>
        </ul>

        <h2>Acceptable use</h2>
        <ul>
          <li>Use Daywave for personal, non-commercial purposes.</li>
          <li>
            Don't try to disrupt the site or its API, overload them with automated requests, or get
            around their limits or security.
          </li>
        </ul>

        <h2>Daywave content</h2>
        <p>
          Daywave's name, design and editorial notes belong to Matías Galeano. You can share links
          to Daywave and to each edition.
        </p>

        <h2>Children</h2>
        <p>Daywave is not directed at children under 13.</p>

        <h2>Warranties and liability</h2>
        <p>
          To the extent permitted by law, Daywave is provided as is, without warranties, and Matías
          Galeano is not liable for damages arising from its use or from services run by others,
          such as Spotify, Cloudflare or Amazon Web Services. Nothing in these terms limits rights
          that the law does not allow to be waived.
        </p>

        <h2>Contact and changes</h2>
        <p>
          For questions about these terms, write to
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. If these terms change, this page will show the new version and its date.
        </p>
      } @else {
        <p class="legal-meta">
          Última actualización: 28 de noviembre de 2026 ·
          <a class="edition-link underline" routerLink="/terms" hreflang="en" lang="en"
            >Read in English</a
          >
        </p>
        <h1 #heading id="terms-title" class="edition-title" tabindex="-1">Términos de uso</h1>
        <p>
          Daywave es un proyecto personal y gratuito de Matías Galeano que comparte una canción por
          día en daywave.club. Al usar Daywave aceptás estos términos y la
          <a class="edition-link underline" routerLink="/privacidad">política de privacidad</a>. Si
          no estás de acuerdo, no uses el sitio.
        </p>

        <h2>El servicio</h2>
        <ul>
          <li>Daywave no requiere cuenta y se ofrece sin costo.</li>
          <li>
            La canción de cada día es una elección editorial. Daywave puede cambiar, pausar o
            terminar el servicio, o cualquier parte de él, en cualquier momento, y no garantiza que
            esté siempre disponible ni libre de errores.
          </li>
        </ul>

        <h2>Contenido de Spotify</h2>
        <ul>
          <li>
            Las canciones, portadas, reproductores y playlists vienen de Spotify y pertenecen a
            Spotify y a sus titulares de derechos. El reproductor es el embed oficial de Spotify,
            sin modificaciones.
          </li>
          <li>
            Escuchar desde el reproductor o en Spotify está sujeto a los
            <a
              class="edition-link underline"
              href="https://www.spotify.com/legal/end-user-agreement/"
              target="_blank"
              rel="noopener noreferrer"
              >Términos de uso de Spotify<span class="sr-only"> (se abre en otra pestaña)</span></a
            >. Cuánto se escucha de cada canción depende de Spotify y de si tenés una sesión
            iniciada.
          </li>
          <li>
            Daywave no está afiliado a Spotify ni cuenta con su patrocinio o aval. Spotify es una
            marca de Spotify AB.
          </li>
          <li>No descargues, grabes ni redistribuyas contenido de Spotify a través de Daywave.</li>
        </ul>

        <h2>Uso aceptable</h2>
        <ul>
          <li>Usá Daywave con fines personales y no comerciales.</li>
          <li>
            No intentes interrumpir el sitio o su API, saturarlos con solicitudes automáticas ni
            eludir sus límites o su seguridad.
          </li>
        </ul>

        <h2>Contenido de Daywave</h2>
        <p>
          El nombre, el diseño y las notas editoriales de Daywave pertenecen a Matías Galeano. Podés
          compartir enlaces a Daywave y a cada edición.
        </p>

        <h2>Menores</h2>
        <p>Daywave no está dirigido a menores de 13 años.</p>

        <h2>Garantías y responsabilidad</h2>
        <p>
          En la medida en que la ley lo permita, Daywave se ofrece tal como está, sin garantías, y
          Matías Galeano no responde por daños derivados de su uso ni de servicios que operan otros,
          como Spotify, Cloudflare o Amazon Web Services. Nada de estos términos limita derechos que
          la ley no permite renunciar.
        </p>

        <h2>Contacto y cambios</h2>
        <p>
          Para consultas sobre estos términos, escribí a
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. Si estos términos cambian, esta página mostrará la nueva versión y su fecha.
        </p>
      }
    </article>
  `,
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TermsPage {
  protected readonly english = inject(ActivatedRoute).snapshot.data['lang'] === 'en';
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');

  constructor() {
    afterNextRender({ write: () => this.heading().nativeElement.focus({ preventScroll: true }) });
  }
}
