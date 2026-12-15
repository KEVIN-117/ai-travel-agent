/* Internacionalización: español e inglés. Sin DOM, para probarla con bun test.
   - translate(lang, clave, { parámetros }) para textos sueltos.
   - El HTML marca sus textos con data-i18n (texto), data-i18n-html (texto con <em>/<br> del propio diccionario)
     y data-i18n-attr="atributo:clave; otro:clave"; app.js los aplica con applyTranslations. */

export const LANGS = ['es', 'en'];

export const DICT = {
  es: {
    'doc.title': 'Agente de viajes con IA',
    'lang.group': 'Idioma',
    // Inicio
    'onb.aria': 'Bienvenida',
    'onb.photo': 'Vista desde la ventana de un avión al atardecer',
    'onb.listen': 'Tú hablas. Nosotros planeamos.',
    'onb.title': 'Viajes con IA<em>Planear es simple</em>',
    'onb.text': 'Explora paquetes, planifica tu viaje con un agente que consulta el clima y guarda tus planes, todo en una sola app.',
    'onb.skip': 'Saltar',
    'onb.start': 'Comenzar',
    // Navegación
    'nav.main': 'Navegación principal',
    'nav.home': 'Inicio',
    'nav.explore': 'Explorar',
    'nav.favorites': 'Favoritos',
    'nav.saved': 'Guardados',
    'nav.menu': 'Menú',
    'nav.quick': 'Accesos rápidos',
    'nav.back': 'Volver',
    'nav.backExplore': 'Volver a Explorar',
    // Explorar
    'home.aria': 'Explorar paquetes',
    'home.title': 'Simplifica <em>tus viajes</em>',
    'home.favTitle': 'Tus <em>favoritos</em>',
    'home.search': 'Buscar destinos',
    'home.searchBtn': 'Buscar',
    'home.types': 'Tipo de paquete',
    'home.profile': 'Perfil',
    'type.all': 'Todos',
    'type.flight': 'Vuelos',
    'type.hotel': 'Hoteles',
    'type.tour': 'Tours',
    'tag.ai': 'IA',
    'tag.flight': 'Vuelo',
    'tag.hotel': 'Hotel',
    'tag.tour': 'Tour',
    'days.one': '{n} día',
    'days.other': '{n} días',
    'card.fav': 'Guardar en favoritos',
    'card.ask': 'Planificar este viaje con IA',
    'explore.error': 'No se pudieron cargar los viajes. Revisa tu conexión e intenta de nuevo.',
    'explore.loading': 'Cargando viajes…',
    'explore.noMatch': 'Ningún viaje coincide con “{query}”.',
    'explore.noFavorites': 'Aún no tienes favoritos. Toca el corazón de un viaje para guardarlo aquí.',
    'explore.empty': 'Aún no hay viajes.',
    // Guardados
    'saved.aria': 'Viajes guardados',
    'saved.title': 'Viajes <em>guardados</em>',
    'saved.sub': 'Los planes que la IA guardó cuando se lo pediste.',
    'trip.delete': 'Borrar viaje guardado',
    'trip.confirmDelete': '¿Borrar este viaje guardado?',
    'trip.again': 'Planificar de nuevo con IA',
    'trips.error': 'No se pudieron cargar tus viajes guardados. Revisa tu conexión e intenta de nuevo.',
    'trips.loading': 'Cargando viajes guardados…',
    'trips.empty': 'Aún no hay viajes guardados. Planifica un viaje en el chat y pídele a la IA que lo guarde.',
    'date.months': 'ene,feb,mar,abr,may,jun,jul,ago,sep,oct,nov,dic',
    'date.format': '{d} {m} {y}',
    // Chat
    'chat.aria': 'Chat con la IA',
    'chat.open': 'Abrir el chat',
    'chat.close': 'Cerrar el chat',
    'chat.closeTitle': 'Cerrar (Esc)',
    'chat.new': 'Nueva conversación',
    'chat.photo': 'Avión de frente en la pista',
    'chat.title': '¿Qué <br>necesitas?',
    'chat.kinds': 'Tipo de viaje',
    'chat.label': 'Chat con IA',
    'chat.labelNamed': 'Chat con {name}',
    'chat.status': 'Tu agente de viajes · en línea',
    'chat.placeholder': '›››› Pregunta por tu viaje',
    'chat.input': 'Escribe tu mensaje',
    'chat.send': 'Enviar',
    'chat.greeting': '¡Hola! Soy tu agente de viajes. Cuéntame a dónde quieres ir y lo planifico, con el clima incluido.',
    'chat.greetingNamed': '¡Hola! Soy {name}, tu agente de viajes. Cuéntame a dónde quieres ir y lo planifico, con el clima incluido.',
    'chat.plan': 'Planifica un viaje a {place}',
    'kind.hotel': 'Hotel',
    'kind.flight': 'Vuelo',
    'kind.tour': 'Tour',
    'sugg.1': 'Planifica 3 días en el Salar de Uyuni',
    'sugg.2': '¿Qué clima hace en Cusco esta semana?',
    'sugg.3': 'Muéstrame paquetes de hotel',
    'weather.humidity': 'humedad {n}%',
    // Errores del chat (por código del servidor)
    'error.model': 'No pude conectarme al modelo.',
    'error.busy': 'Estoy con mucha demanda, intenta en un momento.',
    'error.notConfigured': 'El agente todavía no está configurado.',
    'error.unreachable': 'No pude conectarme al modelo. Revisa la conexión e intenta en un momento.',
    'error.tooLong': 'El mensaje es demasiado largo (máximo 2000 caracteres).',
    'error.offline': 'No pude conectarme con el servidor. Revisa tu conexión e intenta de nuevo.',
    'error.generic': 'Algo falló, intenta de nuevo.',
  },
  en: {
    'doc.title': 'AI travel agent',
    'lang.group': 'Language',
    'onb.aria': 'Welcome',
    'onb.photo': 'View from an airplane window at sunset',
    'onb.listen': 'You talk. We plan.',
    'onb.title': 'AI-powered<em>Travel made simple</em>',
    'onb.text': 'Explore packages, plan your trip with an agent that checks the weather, and save your plans, all in one app.',
    'onb.skip': 'Skip',
    'onb.start': 'Get started',
    'nav.main': 'Main navigation',
    'nav.home': 'Home',
    'nav.explore': 'Explore',
    'nav.favorites': 'Favorites',
    'nav.saved': 'Saved',
    'nav.menu': 'Menu',
    'nav.quick': 'Quick links',
    'nav.back': 'Back',
    'nav.backExplore': 'Back to Explore',
    'home.aria': 'Explore packages',
    'home.title': 'Simplify <em>your travels</em>',
    'home.favTitle': 'Your <em>favorites</em>',
    'home.search': 'Search destinations',
    'home.searchBtn': 'Search',
    'home.types': 'Package type',
    'home.profile': 'Profile',
    'type.all': 'All',
    'type.flight': 'Flights',
    'type.hotel': 'Hotels',
    'type.tour': 'Tours',
    'tag.ai': 'AI',
    'tag.flight': 'Flight',
    'tag.hotel': 'Hotel',
    'tag.tour': 'Tour',
    'days.one': '{n} day',
    'days.other': '{n} days',
    'card.fav': 'Save to favorites',
    'card.ask': 'Plan this trip with AI',
    'explore.error': 'Couldn’t load trips. Check your connection and try again.',
    'explore.loading': 'Loading trips…',
    'explore.noMatch': 'No trips match “{query}”.',
    'explore.noFavorites': 'No favorites yet. Tap the heart on a trip to keep it here.',
    'explore.empty': 'No trips yet.',
    'saved.aria': 'Saved trips',
    'saved.title': 'Saved <em>trips</em>',
    'saved.sub': 'Plans the AI saved for you when you asked it to.',
    'trip.delete': 'Delete saved trip',
    'trip.confirmDelete': 'Delete this saved trip?',
    'trip.again': 'Plan again with AI',
    'trips.error': 'Couldn’t load your saved trips. Check your connection and try again.',
    'trips.loading': 'Loading saved trips…',
    'trips.empty': 'No saved trips yet. Plan a trip in the chat and ask the AI to save it.',
    'date.months': 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
    'date.format': '{m} {d}, {y}',
    'chat.aria': 'Chat with the AI',
    'chat.open': 'Open the chat',
    'chat.close': 'Close the chat',
    'chat.closeTitle': 'Close (Esc)',
    'chat.new': 'New conversation',
    'chat.photo': 'Airplane facing the camera on the runway',
    'chat.title': 'What do <br>you need?',
    'chat.kinds': 'Trip type',
    'chat.label': 'Chat with AI',
    'chat.labelNamed': 'Chat with {name}',
    'chat.status': 'Your travel agent · online',
    'chat.placeholder': '›››› Ask about your trip',
    'chat.input': 'Type your message',
    'chat.send': 'Send',
    'chat.greeting': 'Hi! I’m your travel agent. Tell me where you want to go and I’ll plan it, weather included.',
    'chat.greetingNamed': 'Hi! I’m {name}, your travel agent. Tell me where you want to go and I’ll plan it, weather included.',
    'chat.plan': 'Plan a trip to {place}',
    'kind.hotel': 'Hotel',
    'kind.flight': 'Flight',
    'kind.tour': 'Tour',
    'sugg.1': 'Plan 3 days in the Uyuni Salt Flat',
    'sugg.2': 'What’s the weather in Cusco this week?',
    'sugg.3': 'Show me hotel packages',
    'weather.humidity': 'humidity {n}%',
    'error.model': 'I couldn’t connect to the model.',
    'error.busy': 'I’m getting a lot of requests, try again in a moment.',
    'error.notConfigured': 'The agent isn’t set up yet.',
    'error.unreachable': 'I couldn’t connect to the model. Check the connection and try again in a moment.',
    'error.tooLong': 'The message is too long (2000 characters max).',
    'error.offline': 'I couldn’t reach the server. Check your connection and try again.',
    'error.generic': 'Something went wrong, please try again.',
  },
};

/** @param {string} lang */
const dict = lang => DICT[/** @type {'es' | 'en'} */ (lang)] ?? DICT.es;

// Texto plano: quien lo meta en HTML debe escapar los parámetros que vengan de afuera.
/** @param {string} lang @param {string} key @param {Record<string, string | number>} [params] */
export const translate = (lang, key, params = {}) => {
  /** @type {Record<string, string>} */
  const d = dict(lang);
  /** @type {Record<string, string>} */
  const es = DICT.es;
  const text = d[key] ?? es[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`));
};

// «1 día» / «3 días»: claves `${base}.one` y `${base}.other`.
/** @param {string} lang @param {string} base @param {number} n */
export const plural = (lang, base, n) => translate(lang, `${base}.${n === 1 ? 'one' : 'other'}`, { n });

// «2026-12-14 10:00:00» → «14 dic 2026» / «Dec 14, 2026» (sin Intl: igual en cualquier navegador).
/** @param {string} lang @param {string} sqlDate */
export const dateLabel = (lang, sqlDate) => {
  const [y, m, d] = sqlDate.slice(0, 10).split('-').map(Number);
  const month = translate(lang, 'date.months').split(',')[m - 1];
  return month && y && d ? translate(lang, 'date.format', { d, m: month, y }) : sqlDate;
};

// Idioma inicial: el que eligió el usuario; si no, el del navegador; si no, español.
/** @param {{ stored?: string | null, languages?: readonly string[] }} input */
export const detectLang = ({ stored, languages = [] }) => {
  if (stored && LANGS.includes(stored)) return stored;
  return languages.map(l => l.slice(0, 2).toLowerCase()).find(l => LANGS.includes(l)) ?? 'es';
};
