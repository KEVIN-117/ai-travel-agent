/* AI Travel Agent · lógica de la UI (sin librerías)
   - Router por hash: #inicio, #explorar, #favoritos (Explorar con solo favoritos), #guardados, #chat.
     En escritorio (≥1100px) #chat no es una página: abre el chat como ventana emergente sobre la vista actual.
   - Idioma: español o inglés (i18n.js). Cambia los textos al instante y el agente responde en ese idioma.
   - Explorar: paquetes, filtros, búsqueda y favoritos desde la API (lógica en explore.js)
   - Guardados: los viajes que el agente guardó con save_trip (lógica en trips.js)
   - Chat: las respuestas del agente se pintan como Markdown (markdown.js); sendToAgent() llama a POST /api/chat (el modelo y OpenWeatherMap viven en el servidor). */
import { TYPES, cardsHtml, createExplore, esc, typeLabel } from './explore.js';
import { renderMarkdown } from './markdown.js';
import { createTrips, tripsHtml } from './trips.js';
import { chatErrorText, chatLabel, greetingHtml, loadAgentName } from './agent.js';
import { detectLang, translate } from './i18n.js';

{
  const $ = s => document.querySelector(s);

  /* ---------- Idioma ---------- */
  let lang = detectLang({ stored: localStorage.lang, languages: navigator.languages });
  const t = (key, params) => translate(lang, key, params);
  // Textos fijos del HTML: data-i18n (texto), data-i18n-html (del propio diccionario) y data-i18n-attr.
  const applyTranslations = () => {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
    document.querySelectorAll('[data-i18n-attr]').forEach(el => {
      for (const pair of el.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':').map(s => s.trim());
        el.setAttribute(attr, t(key));
      }
    });
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  };

  /* ---------- Router ---------- */
  // Rutas → vista que se muestra (data-view del body). #favoritos es Explorar con solo favoritos.
  const PAGES = { inicio: 'inicio', explorar: 'explorar', favoritos: 'explorar', guardados: 'guardados', chat: 'chat' };
  const desktop = matchMedia('(min-width:1100px)');
  let current = ''; // última ruta que no fue #chat
  let onChatOpen = () => { }; // la sección del chat lo define más abajo
  const setChatOpen = open => {
    document.body.classList.toggle('chat-open', open);
    $('#launcher').setAttribute('aria-expanded', open);
    if (open) onChatOpen();
  };
  const route = () => {
    let r = location.hash.slice(1) in PAGES ? location.hash.slice(1) : 'inicio';
    let openChat = false;
    if (r === 'chat' && desktop.matches) { // escritorio: la vista actual + ventana emergente
      r = current && current !== 'inicio' ? current : 'explorar';
      history.replaceState(null, '', '#' + r);
      openChat = true;
    }
    const changed = r !== current;
    current = r;
    const page = PAGES[r];
    document.body.dataset.view = page;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === r));
    $('#menu').hidden = true;
    if (changed) window.scrollTo(0, 0);
    if (page === 'explorar') showFavorites(r === 'favoritos');
    if (page === 'guardados' && changed) trips.load(); // el agente pudo guardar algo nuevo
    if (openChat) setChatOpen(true);
  };

  /* ---------- Inicio: onda de audio ---------- */
  const bars = [6, 8, 18, 12, 18, 12, 17, 9, 6, 6, 9, 17, 12, 18, 12, 17, 8, 5, 8, 18, 12, 18, 12, 17, 9, 6];
  $('#wave').innerHTML = bars.map((h, i) =>
    `<i style="height:${h}px;animation-delay:${(i % 7) * -0.17}s"></i>`).join('');

  /* ---------- Explorar: tarjetas desde GET /api/packages (lógica en explore.js) ---------- */
  const renderCards = state => { $('#cards').innerHTML = cardsHtml(state, lang); };
  const explore = createExplore({ fetch, render: renderCards });
  const drawChips = () => {
    $('#chips').innerHTML = TYPES.map(id =>
      `<button class="chip glass" role="tab" data-t="${id}" aria-selected="${id === explore.state.filter}">
         <span class="ic"><svg><use href="#i-cats"/></svg></span>${esc(typeLabel(id, lang))}</button>`).join('');
  };
  explore.load();

  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-selected', c === b));
    explore.setFilter(b.dataset.t);
  });
  // #favoritos: misma pantalla, solo favoritos y otro título.
  const drawHomeTitle = () => { $('#homeTitle').innerHTML = t(explore.state.favorites ? 'home.favTitle' : 'home.title'); };
  const showFavorites = on => {
    if (explore.state.favorites !== on) explore.setFavoritesOnly(on);
    drawHomeTitle();
  };
  $('#cards').addEventListener('click', e => {
    const f = e.target.closest('[data-fav]');
    if (f) explore.toggleFavorite(+f.dataset.fav);
    const g = e.target.closest('[data-ask]');
    if (g) pending = t('chat.plan', { place: g.dataset.ask });
  });
  $('#search').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#q');
    if (getComputedStyle(inp).display === 'none') { location.hash = 'chat'; return; } // móvil: el botón abre el chat
    explore.setQuery(inp.value);
  });
  $('#q').addEventListener('input', e => explore.setQuery(e.target.value));

  /* ---------- Guardados: GET /api/trips (lógica en trips.js) ---------- */
  const renderTrips = state => { $('#trips').innerHTML = tripsHtml(state, lang); };
  const trips = createTrips({ fetch, render: renderTrips });
  $('#trips').addEventListener('click', e => {
    const d = e.target.closest('[data-del]');
    if (d && confirm(t('trip.confirmDelete'))) trips.remove(+d.dataset.del);
    const a = e.target.closest('[data-ask]');
    if (a) pending = t('chat.plan', { place: a.dataset.ask });
  });

  const menu = $('#menu'), menuBtn = $('#menuBtn');
  menuBtn.addEventListener('click', () => {
    menu.hidden = !menu.hidden; menuBtn.setAttribute('aria-expanded', !menu.hidden);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) menu.hidden = true; });

  /* ---------- Chat ---------- */
  const kinds = [
    { id: 'hotel', img: 'hotel' },
    { id: 'flight', img: 'plane-front' },
    { id: 'tour', img: 'tour' },
  ];
  let kind = 'flight', pending = '';
  const drawPicker = () => {
    $('#picker').innerHTML = kinds.map(k =>
      `<button class="pick" role="radio" aria-checked="${k.id === kind}" data-k="${k.id}">
         <span><img src="assets/${k.img}.jpg" alt=""></span><span>${esc(t(`kind.${k.id}`))}</span></button>`).join('');
  };
  $('#picker').addEventListener('click', e => {
    const b = e.target.closest('.pick'); if (!b) return;
    kind = b.dataset.k; drawPicker();
  });

  const msgs = $('#msgs'), chat = $('#v-chat');
  const add = (who, html) => {
    const d = document.createElement('div');
    d.className = 'msg ' + who; d.innerHTML = html;
    msgs.append(d); msgs.scrollTop = msgs.scrollHeight; return d;
  };
  const drawSuggestions = () => {
    $('#sugg').innerHTML = ['sugg.1', 'sugg.2', 'sugg.3'].map(k => `<button type="button">${esc(t(k))}</button>`).join('');
  };

  // Nombre del agente (AGENT_NAME): llega del servidor y cambia el saludo y las etiquetas «Chat con …».
  let agentName = null, greeting = null;
  const drawAgentLabels = () => {
    document.querySelectorAll('[data-agent-label]').forEach(el => { el.textContent = chatLabel(agentName, lang); });
    if (greeting?.isConnected) greeting.innerHTML = greetingHtml(agentName, lang); // solo si sigue siendo el saludo
  };
  const greet = () => { greeting = add('ai', greetingHtml(agentName, lang)); };
  loadAgentName(fetch).then(name => { agentName = name; drawAgentLabels(); });

  // La humedad llega como número: la palabra la pone la UI en su idioma.
  const weatherHtml = w => `
      <div class="wx"><svg><use href="#i-sun"/></svg>
        <div><b>${esc(w.temp)}°</b><small>${esc(w.place)} · ${esc(w.desc)}${w.humidity === undefined ? '' : ` · ${esc(t('weather.humidity', { n: w.humidity }))}`}</small></div>
      </div>`;

  // Cada conversación nueva cambia de sesión: una respuesta que llega tarde no revive la anterior.
  let session = 0;
  const newConversation = () => {
    session++;
    delete localStorage.convId;
    msgs.replaceChildren();
    chat.classList.remove('talking');
    $('#sugg').hidden = false;
    greet();
    $('#msg').focus({ preventScroll: true });
  };
  $('#newChat').addEventListener('click', newConversation);

  // Llama al agente del servidor (POST /api/chat) en el idioma elegido. Cualquier fallo se muestra como texto en el chat.
  const sendToAgent = async text => {
    const mine = session;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: localStorage.convId ?? null, message: text, kind, lang }),
      });
      const data = await res.json();
      if (!res.ok) return { text: chatErrorText(data.error?.code ?? '', data.error?.message ?? '', lang) };
      if (mine === session) localStorage.convId = data.conversationId;
      return data;
    } catch {
      return { text: chatErrorText('offline', '', lang) };
    }
  };

  // Escritorio: ventana emergente. Al abrirse envía lo pendiente (p. ej. «Planifica un viaje a…» de una tarjeta).
  onChatOpen = () => {
    if (pending) { const p = pending; pending = ''; send(p); }
    $('#msg').focus({ preventScroll: true });
  };
  const closeChat = () => { setChatOpen(false); $('#launcher').focus(); };
  $('#minimize').addEventListener('click', closeChat);
  $('#launcher').addEventListener('click', () => setChatOpen(true));
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('chat-open')) closeChat();
  });

  const send = async text => {
    text = text.trim(); if (!text) return;
    chat.classList.add('talking');
    add('me', esc(text));
    $('#sugg').hidden = true;
    const typing = add('ai typing', '<i></i><i></i><i></i>');
    const r = await sendToAgent(text);
    typing.className = 'msg ai';
    typing.innerHTML = renderMarkdown(r.text) + (r.weather ? weatherHtml(r.weather) : '');
    msgs.scrollTop = msgs.scrollHeight;
  };
  // Al recargar, recupera la conversación guardada en el servidor.
  const restore = async () => {
    const id = localStorage.convId; if (!id) return;
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/messages`);
      if (res.status === 404) { delete localStorage.convId; return; } // el servidor ya no la tiene
      if (!res.ok) return;
      const history = await res.json();
      if (!history.length) return;
      history.forEach(m => m.role === 'user'
        ? add('me', esc(m.content))
        : add('ai', renderMarkdown(m.content) + (m.weather ? weatherHtml(m.weather) : '')));
      chat.classList.add('talking');
      $('#sugg').hidden = true;
    } catch { /* sin conexión: se empieza en blanco */ }
  };

  $('#composer').addEventListener('submit', e => {
    e.preventDefault(); const i = $('#msg'); send(i.value); i.value = '';
  });
  $('#sugg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) send(b.textContent); });
  addEventListener('hashchange', () => {
    if (location.hash === '#chat' && pending) { send(pending); pending = ''; }
  });

  /* ---------- Cambio de idioma: todo lo que tiene texto se vuelve a pintar ---------- */
  // Lo ya conversado queda como está; desde el próximo mensaje el agente responde en el idioma nuevo.
  const setLang = next => {
    lang = next;
    applyTranslations();
    drawChips();
    drawHomeTitle();
    renderCards(explore.state);
    renderTrips(trips.state);
    drawPicker();
    drawSuggestions();
    drawAgentLabels();
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lang]');
    if (b && b.dataset.lang !== lang) { localStorage.lang = b.dataset.lang; setLang(b.dataset.lang); } // queda elegido
  });

  setLang(lang);
  greet();
  restore();

  // El router arranca al final, cuando Explorar, Guardados y el chat ya existen.
  addEventListener('hashchange', route);
  desktop.addEventListener('change', route);
  route();
}
