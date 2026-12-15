# AI Travel Agent · UI responsive

HTML, CSS y JavaScript propios, sin librerías de UI. Basado en el Figma "AI Travel App (Case Study)".

## Archivos
- `index.html`: las tres pantallas y el sprite de iconos (SVG propio).
- `styles.css`: tokens del Figma y los tres tamaños (móvil, tablet, escritorio).
- `app.js`: navegación por hash (`#inicio`, `#explorar`, `#chat`) y conexión de eventos con el DOM. Se carga como módulo.
- `markdown.js`: motor de Markdown para las respuestas del agente (títulos, listas, tablas, código, citas, enlaces). Escapa todo antes de dar formato. Sus pruebas están en `server/test/ui.markdown.test.ts`.
- `explore.js`: lógica de Explorar sin DOM (consulta a `/api/packages`, favoritos, modo solo favoritos, HTML de las tarjetas). Sus pruebas están en `server/test/ui.explore.test.ts`.
- `i18n.js`: diccionarios español e inglés, `translate`, plurales, fechas y detección del idioma inicial (el guardado, si no el del navegador, si no español). Sus pruebas, que verifican que los dos diccionarios tengan las mismas claves, están en `server/test/ui.i18n.test.ts`.
- `router.js`: qué vista mostrar para cada hash (en escritorio, `#chat` abre la ventana emergente). Pruebas en `server/test/ui.router.test.ts`.
- `chat.js`: cliente de `POST /api/chat` y del historial (`convId` en `localStorage`). Pruebas en `server/test/ui.chat.test.ts`.
- `agent.js`: textos que dependen del nombre del agente (`GET /api/agent`): saludo y etiquetas «Chat con …». Sus pruebas están en `server/test/ui.agent.test.ts`.
- `trips.js`: lógica de Guardados sin DOM (consulta a `/api/trips`, borrado optimista, HTML de las tarjetas). Sus pruebas están en `server/test/ui.trips.test.ts`.
- `assets/`: fotos tomadas del Figma (recortadas para quitar marcas de agua).

## Tokens (frame "colors" del Figma)
| Token | Valor |
|---|---|
| `--lime` | `#e7fd59` |
| `--indigo` | `#4c51ba` |
| `--ink` | `#07080b` |
| `--white` | `#ffffff` |
Tipografías: Poppins (titular de bienvenida), Inter (resto), Helvetica Neue en la píldora «Chat con …».

## Breakpoints
- **Móvil (< 700px):** igual al Figma. Pantallas a pantalla completa, chips con scroll horizontal, tarjetas apiladas, dock flotante abajo.
- **Tablet (700 a 1099px):** mismo esquema móvil; las tarjetas pasan a 2 columnas cuando caben (mínimo 340px por tarjeta).
- **Bienvenida desde 900px:** dos columnas, texto a la izquierda y la foto de la ventana en un marco a la derecha; el botón circular pasa a «Comenzar».
- **Escritorio (≥ 1100px):** densidad de escritorio. Los tamaños táctiles del móvil se reducen: botones de 44px, íconos de 20px, chips de 40px y etiquetas de 28px.
  - El dock se convierte en una barra lateral de cristal de 72px (inicio, favoritos, guardados, y el orbe de IA abajo).
  - Cabecera compacta en una sola fila: título de una línea, buscador expandido, ubicación y avatar.
  - Tarjetas de ~300px de alto en rejilla automática (mínimo 280px de ancho): 3 columnas a 1280px, 4 a 1440px, 5 a 1920px.
  - Chat: en escritorio no es una página. Un botón flotante «Chat con …» (abajo a la derecha de Explorar) abre una ventana emergente de 380 a 440px de ancho que reutiliza el diseño del chat móvil: la foto del avión de fondo, «¿Qué necesitas?», el selector y el cuadro de texto.
  - Cualquier enlace a `#chat` (barra lateral, botón de una tarjeta) abre la ventana y deja la URL en `#explorar`. El botón «−» o la tecla Esc la cierran; la conversación se conserva. En móvil y tablet `#chat` sigue siendo una página.

## Backend
La UI la sirve el servidor de `server/` en `http://localhost:3000`; abrir `index.html` directo no funciona, porque necesita la API.
- Rutas: `#inicio`, `#explorar`, `#favoritos` (Explorar con solo favoritos), `#guardados` y `#chat` (en escritorio abre la ventana emergente sobre la vista actual).
- Explorar y Favoritos: `GET /api/packages?type=&q=&favorites=1`, `PUT`/`DELETE /api/favorites/:id`.
- Guardados: `GET /api/trips` y `DELETE /api/trips/:id` (pide confirmación). «Plan again with AI» abre el chat con ese destino.
- Chat: `sendToAgent(text)` llama a `POST /api/chat` y recibe `{ conversationId, text, weather? }`; al cargar, recupera la conversación con `GET /api/conversations/:id/messages`, tarjeta del clima incluida. El botón «+» empieza una conversación nueva (olvida `convId`; una respuesta que llega tarde no revive la anterior).

## Idioma y barra de scroll

- La UI está en español e inglés. El selector ES | EN (en Inicio, junto al avatar en Explorar y en Guardados) cambia todos los textos al instante, recuerda la elección en `localStorage.lang` y hace que el agente responda en ese idioma (`lang` en `POST /api/chat`).
- En el HTML, los textos fijos llevan `data-i18n` (texto), `data-i18n-html` (con `<em>`/`<br>` del propio diccionario) o `data-i18n-attr="placeholder:clave; aria-label:clave"`. Para agregar un texto: la clave en los dos diccionarios de `i18n.js` (la prueba falla si falta en uno).
- Lo ya conversado no se traduce; desde el siguiente mensaje el agente responde en el idioma nuevo. Las sugerencias del chat usan destinos reales (Uyuni, Cusco).
- Barra de scroll propia: fina, de cristal, y lima al pasar el mouse sobre lo que se desplaza (página, conversación, tablas y código). En Safari se logra con `::-webkit-scrollbar`. La conversación reserva el hueco de la barra (`scrollbar-gutter`) para que no se monte sobre las burbujas.
