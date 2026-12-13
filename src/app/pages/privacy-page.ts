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
 * Política de privacidad en español (/privacidad) e inglés (/privacy). Describe solo lo que el
 * código y la infraestructura hacen hoy; actualizarla junto con cualquier servicio externo nuevo.
 */
@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink],
  host: { '[attr.lang]': 'english ? "en" : null' },
  template: `
    <article class="edition-rule max-w-[60rem]" aria-labelledby="privacy-title">
      @if (english) {
        <p class="legal-meta">
          Last updated: December 13, 2026 ·
          <a class="edition-link underline" routerLink="/privacidad" hreflang="es" lang="es"
            >Leer en español</a
          >
        </p>
        <h1 #heading id="privacy-title" class="edition-title" tabindex="-1">Privacy policy</h1>
        <p>
          Daywave is a personal project by Matías Galeano that shares one song a day at
          daywave.matiasgaleano.dev. It has no accounts, forms, analytics or advertising, and it
          does not set its own cookies. This page explains what data is processed when you visit it.
          Your use of Daywave is subject to this policy.
        </p>

        <h2>What Daywave processes</h2>
        <ul>
          <li>
            <strong>Theme preference.</strong> If you choose Light or Dark, your browser stores that
            choice in local storage (<code>365-tracks-theme</code>). It never leaves your device.
            Clear this site's data to remove it.
          </li>
          <li>
            <strong>Language preference.</strong> If you choose ES or EN, your browser stores that
            choice in local storage (<code>daywave-language</code>) so the site opens in that
            language next time. It never leaves your device. Without a choice, the site uses the
            language in the address or your browser's language settings.
          </li>
          <li>
            <strong>Time zone.</strong> To pick today's song, the page sends your browser's time
            zone (for example, <code>America/Argentina/Buenos_Aires</code>) to the Daywave API. It
            is not stored. The API keeps technical execution and error logs for 30 days, without
            your IP address or time zone.
          </li>
        </ul>
        <p>Daywave does not sell, share or use any of this for profiling.</p>

        <h2>Services that receive your request</h2>
        <ul>
          <li>
            <strong>Cloudflare</strong> hosts the site. Like any server, it receives your IP address
            and technical request data to deliver and protect the site, and it may ask your browser
            to report network errors. Daywave keeps its Worker logs turned off.
            <a
              class="edition-link underline"
              href="https://www.cloudflare.com/privacypolicy/"
              target="_blank"
              rel="noopener noreferrer"
              >Cloudflare's privacy policy<span class="sr-only"> (opens in a new tab)</span></a
            >.
          </li>
          <li>
            <strong>Amazon Web Services</strong> runs the API, which receives your IP address to
            answer each request.
            <a
              class="edition-link underline"
              href="https://aws.amazon.com/privacy/"
              target="_blank"
              rel="noopener noreferrer"
              >AWS privacy notice<span class="sr-only"> (opens in a new tab)</span></a
            >.
          </li>
          <li>
            <strong>Spotify</strong> hosts the album artwork. Daywave looks up the cover of each
            published edition when it is shown and sends your browser to Spotify's servers for the
            image; Daywave does not store it. Links to Spotify open in a new tab.
          </li>
        </ul>
        <p>
          The footer links to Daywave's profiles on X, Instagram, Threads and Facebook. The site
          loads nothing from those networks: they only receive your visit if you open a link, and
          their own privacy policies apply there.
        </p>

        <h2>Spotify player and cookies</h2>
        <p>
          The Spotify player loads only when you select “Listen here”. From then on, the content
          comes from Spotify: Spotify places its own cookies and similar technologies, and lets
          third parties place cookies on your browser, to collect information about your browsing
          activity and use it as described in its own policies. Daywave does not read or receive
          that information. If you have a Spotify session in your browser, the player may use it.
        </p>
        <p>
          <a
            class="edition-link underline"
            href="https://www.spotify.com/legal/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            >Spotify Privacy Policy<span class="sr-only"> (opens in a new tab)</span></a
          >
          ·
          <a
            class="edition-link underline"
            href="https://www.spotify.com/legal/cookies-policy/"
            target="_blank"
            rel="noopener noreferrer"
            >Spotify Cookie Policy<span class="sr-only"> (opens in a new tab)</span></a
          >
        </p>

        <h2>Your choices</h2>
        <ul>
          <li>Don't open the player: “Listen on Spotify” takes you to Spotify instead.</li>
          <li>Block third-party cookies or delete cookies in your browser settings.</li>
          <li>Manage Spotify's optional cookies from Spotify's cookie settings.</li>
          <li>Clear this site's data to remove the theme and language preferences.</li>
        </ul>

        <h2>Children</h2>
        <p>Daywave is not directed at children under 13.</p>

        <h2>Contact and changes</h2>
        <p>
          For questions about this policy or your data, write to
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. If Daywave starts processing other data or uses another service, this page will change
          first and show its new date. See also the
          <a class="edition-link underline" routerLink="/terms">terms of use</a>.
        </p>
      } @else {
        <p class="legal-meta">
          Última actualización: 13 de diciembre de 2026 ·
          <a class="edition-link underline" routerLink="/privacy" hreflang="en" lang="en"
            >Read in English</a
          >
        </p>
        <h1 #heading id="privacy-title" class="edition-title" tabindex="-1">
          Política de privacidad
        </h1>
        <p>
          Daywave es un proyecto personal de Matías Galeano que comparte una canción por día en
          daywave.matiasgaleano.dev. No tiene cuentas, formularios, analíticas ni publicidad, y no
          usa cookies propias. Esta página explica qué datos se tratan cuando lo visitás. Usar
          Daywave implica aceptar esta política.
        </p>

        <h2>Qué trata Daywave</h2>
        <ul>
          <li>
            <strong>Preferencia de tema.</strong> Si elegís Claro u Oscuro, tu navegador guarda esa
            elección en el almacenamiento local (<code>365-tracks-theme</code>). Nunca sale de tu
            dispositivo. Para quitarla, borrá los datos de este sitio.
          </li>
          <li>
            <strong>Preferencia de idioma.</strong> Si elegís ES o EN, tu navegador guarda esa
            elección en el almacenamiento local (<code>daywave-language</code>) para abrir el sitio
            en ese idioma la próxima vez. Nunca sale de tu dispositivo. Si no elegiste, el sitio usa
            el idioma de la dirección o la configuración de idioma de tu navegador.
          </li>
          <li>
            <strong>Zona horaria.</strong> Para elegir la canción del día, la página envía la zona
            horaria de tu navegador (por ejemplo, <code>America/Argentina/Buenos_Aires</code>) a la
            API de Daywave. No se guarda. La API conserva registros técnicos de ejecución y errores
            durante 30 días, sin tu dirección IP ni tu zona horaria.
          </li>
        </ul>
        <p>Daywave no vende, comparte ni usa nada de esto para crear perfiles.</p>

        <h2>Servicios que reciben tu solicitud</h2>
        <ul>
          <li>
            <strong>Cloudflare</strong> aloja el sitio. Como cualquier servidor, recibe tu dirección
            IP y datos técnicos de la solicitud para entregar y proteger el sitio, y puede pedirle a
            tu navegador que informe errores de red. Daywave mantiene desactivados los registros de
            su Worker.
            <a
              class="edition-link underline"
              href="https://www.cloudflare.com/privacypolicy/"
              target="_blank"
              rel="noopener noreferrer"
              >Política de privacidad de Cloudflare<span class="sr-only">
                (se abre en otra pestaña)</span
              ></a
            >.
          </li>
          <li>
            <strong>Amazon Web Services</strong> ejecuta la API, que recibe tu dirección IP para
            responder cada solicitud.
            <a
              class="edition-link underline"
              href="https://aws.amazon.com/privacy/"
              target="_blank"
              rel="noopener noreferrer"
              >Aviso de privacidad de AWS<span class="sr-only"> (se abre en otra pestaña)</span></a
            >.
          </li>
          <li>
            <strong>Spotify</strong> aloja las portadas. Daywave busca la portada de cada edición
            publicada cuando se muestra y tu navegador pide la imagen a los servidores de Spotify;
            Daywave no la guarda. Los enlaces a Spotify se abren en otra pestaña.
          </li>
        </ul>
        <p>
          El pie de página enlaza a los perfiles de Daywave en X, Instagram, Threads y Facebook. El
          sitio no carga nada de esas redes: solo reciben tu visita si abrís un enlace, y ahí rigen
          sus propias políticas de privacidad.
        </p>

        <h2>Reproductor de Spotify y cookies</h2>
        <p>
          El reproductor de Spotify se carga solo cuando elegís «Escuchar acá». Desde ese momento el
          contenido llega de Spotify: Spotify coloca sus propias cookies y tecnologías similares, y
          permite que terceros coloquen cookies en tu navegador, para recopilar información sobre tu
          navegación y usarla según sus propias políticas. Daywave no lee ni recibe esa información.
          Si tenés una sesión de Spotify en tu navegador, el reproductor puede usarla.
        </p>
        <p>
          <a
            class="edition-link underline"
            href="https://www.spotify.com/legal/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            >Política de privacidad de Spotify<span class="sr-only">
              (se abre en otra pestaña)</span
            ></a
          >
          ·
          <a
            class="edition-link underline"
            href="https://www.spotify.com/legal/cookies-policy/"
            target="_blank"
            rel="noopener noreferrer"
            >Política de cookies de Spotify<span class="sr-only">
              (se abre en otra pestaña)</span
            ></a
          >
        </p>

        <h2>Tus opciones</h2>
        <ul>
          <li>No abrir el reproductor: «Escuchar en Spotify» te lleva a Spotify.</li>
          <li>
            Bloquear las cookies de terceros o borrar cookies desde la configuración del navegador.
          </li>
          <li>Administrar las cookies opcionales de Spotify desde su configuración de cookies.</li>
          <li>Borrar los datos de este sitio para quitar las preferencias de tema e idioma.</li>
        </ul>

        <h2>Menores</h2>
        <p>Daywave no está dirigido a menores de 13 años.</p>

        <h2>Contacto y cambios</h2>
        <p>
          Para consultas sobre esta política o tus datos, escribí a
          <a class="edition-link underline" href="mailto:daywave@matiasgaleano.dev"
            >daywave&#64;matiasgaleano.dev</a
          >. Si Daywave empieza a tratar otros datos o a usar otro servicio, esta página cambiará
          antes y mostrará su nueva fecha. Ver también los
          <a class="edition-link underline" routerLink="/terminos">términos de uso</a>.
        </p>
      }
    </article>
  `,
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyPage {
  protected readonly english = inject(ActivatedRoute).snapshot.data['lang'] === 'en';
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');

  constructor() {
    afterNextRender({ write: () => this.heading().nativeElement.focus({ preventScroll: true }) });
  }
}
