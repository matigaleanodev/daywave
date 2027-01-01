# Registro de cambios

[English](CHANGELOG.md)

## 1.7.0

- Los enlaces a las ediciones usan la tapa de Cover Art Archive en las tarjetas de Open Graph y X cuando está disponible. El Worker sirve la imagen desde `daywave.club` y usa la tarjeta social de Daywave como respaldo.

## 1.6.3

- Daywave pasa a `https://daywave.club`: los enlaces canónicos, Open Graph, Player Cards, sitemap, robots, la tarjeta social y las páginas legales lo usan. El Worker conserva `daywave.matiasgaleano.dev` como dominio propio para que redirija al nuevo.

## 1.6.2

- Quita las páginas del diagrama de arquitectura: los diagramas interactivos se alojan en el portfolio.

## 1.6.1

- Publica el diagrama interactivo de arquitectura en `/architecture/es` y `/architecture/en`.

## 1.6.0

- Resuelve la reproducción y las portadas de ediciones visibles bajo demanda mediante la API de Daywave.
- Agrega una política pública sobre datos de Spotify en inglés y español y usa el arte de Daywave para las vistas previas sociales.

## 1.5.1

- Los logos del header, el pie y el archivo muestran la marca definitiva en marino y ámbar: la marca y los iconos se versionan para que los navegadores descarten de la caché la identidad anterior.
- El logo del header suma un aro claro en modo oscuro para que el vinilo se distinga sobre el fondo marino.

## 1.5.0

- Identidad visual definitiva: paleta lino, marino y ámbar en la interfaz, el favicon, los iconos, el manifest y la tarjeta de previsualización social.
- Ajustes editoriales en la edición diaria, el prelanzamiento, el archivo y el pie, con mejor lectura en móvil y con texto ampliado.

## 1.4.0

- Agrega navegación bilingüe en español e inglés, con metadatos por idioma y perfiles oficiales en el pie.
- Muestra portadas bajo demanda con respaldo visual editorial.
- Incorpora ediciones extraordinarias al historial, con páginas, metadatos y reproductor propios.

## 1.3.0

- Nueva identidad editorial en temas claro y oscuro: tipografía con serifa y sans, números de edición y una funda con su vinilo en cada edición.
- Una página de prelanzamiento se muestra hasta la primera edición, con una breve intro animada de duración limitada que se detiene sola.
- Animaciones de entrada y microinteracciones. El disco gira al ritmo del reproductor de Spotify integrado. Todo el movimiento se retira si la persona prefiere movimiento reducido.
- Historial agrupado por mes, con un diseño estable mientras carga y un encabezado que se mantiene en una fila hasta 320 px.
- Atribución de Spotify con su logo y radios de las portadas según las directrices de diseño de Spotify.

## 1.2.0

- Las ediciones publicadas con una nota editorial en inglés pueden mostrar una Player Card de X con la portada del álbum y el reproductor oficial de Spotify.
- Las páginas de edición mantienen la nota editorial en español. Las ediciones no publicadas conservan los metadatos sociales genéricos.
