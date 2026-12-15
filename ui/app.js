/* Eventos y DOM. La lógica vive en módulos sin DOM (router, chat, explore, trips, agent, i18n), que tienen pruebas. */
import { TYPES, cardsHtml, createExplore, esc, typeLabel } from './explore.js';
import { renderMarkdown } from './markdown.js';
import { createTrips, tripsHtml } from './trips.js';
import { chatLabel, greetingHtml, loadAgentName } from './agent.js';
import { createChatClient } from './chat.js';
import { resolveRoute } from './router.js';
import { detectLang, translate } from './i18n.js';

{
  const $ = s => document.querySelector(s);

  /* ---------- Idioma ---------- */
  let lang = detectLang({ stored: localStorage.lang, languages: navigator.languages });
  const t = (key, params) => translate(lang, key, params);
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
  const desktop = matchMedia('(min-width:1100px)');
  let current = ''; // última ruta que no fue #chat
  let onChatOpen = () => { }; // la sección del chat lo define más abajo
  const setChatOpen = open => {
    document.body.classList.toggle('chat-open', open);
    $('#launcher').setAttribute('aria-expanded', open);
    if (open) onChatOpen();
  };
  const route = () => {
    const { route: r, page, openChat, replace } = resolveRoute(location.hash, { desktop: desktop.matches, current });
    if (replace) history.replaceState(null, '', '#' + r); // escritorio: #chat no queda en la URL
    const changed = r !== current;
    current = r;
    document.body.dataset.view = page;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === r));
    if (changed) window.scrollTo(0, 0);
    if (page === 'explorar') showFavorites(r === 'favoritos');
    if (page === 'guardados' && changed) trips.load(); // el agente pudo guardar algo nuevo
    if (openChat) setChatOpen(true);
  };

  /* ---------- Inicio ---------- */
  const bars = [6, 8, 18, 12, 18, 12, 17, 9, 6, 6, 9, 17, 12, 18, 12, 17, 8, 5, 8, 18, 12, 18, 12, 17, 9, 6];
  $('#wave').innerHTML = bars.map((h, i) =>
    `<i style="height:${h}px;animation-delay:${(i % 7) * -0.17}s"></i>`).join('');

  /* ---------- Explorar ---------- */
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

  /* ---------- Guardados ---------- */
  const renderTrips = state => { $('#trips').innerHTML = tripsHtml(state, lang); };
  const trips = createTrips({ fetch, render: renderTrips });
  $('#trips').addEventListener('click', e => {
    const d = e.target.closest('[data-del]');
    if (d && confirm(t('trip.confirmDelete'))) trips.remove(+d.dataset.del);
    const a = e.target.closest('[data-ask]');
    if (a) pending = t('chat.plan', { place: a.dataset.ask });
  });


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

  let agentName = null, greeting = null;
  const drawAgentLabels = () => {
    document.querySelectorAll('[data-agent-label]').forEach(el => { el.textContent = chatLabel(agentName, lang); });
    if (greeting?.isConnected) greeting.innerHTML = greetingHtml(agentName, lang); // solo si sigue siendo el saludo
  };
  const greet = () => { greeting = add('ai', greetingHtml(agentName, lang)); };
  loadAgentName(fetch).then(name => { agentName = name; drawAgentLabels(); });

  const weatherHtml = w => `
      <div class="wx"><svg><use href="#i-sun"/></svg>
        <div><b>${esc(w.temp)}°</b><small>${esc(w.place)} · ${esc(w.desc)}${w.humidity === undefined ? '' : ` · ${esc(t('weather.humidity', { n: w.humidity }))}`}</small></div>
      </div>`;

  const client = createChatClient({ fetch, storage: localStorage });
  const newConversation = () => {
    client.newConversation();
    msgs.replaceChildren();
    chat.classList.remove('talking');
    $('#sugg').hidden = false;
    greet();
    $('#msg').focus({ preventScroll: true });
  };
  $('#newChat').addEventListener('click', newConversation);

  // Al abrirse envía lo pendiente (el «Planifica un viaje a…» de una tarjeta).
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
    const r = await client.send({ text, kind, lang });
    typing.className = 'msg ai';
    typing.innerHTML = renderMarkdown(r.text) + (r.weather ? weatherHtml(r.weather) : '');
    msgs.scrollTop = msgs.scrollHeight;
  };
  const restore = async () => {
    const history = await client.restore();
    if (!history.length) return;
    history.forEach(m => m.role === 'user'
      ? add('me', esc(m.content))
      : add('ai', renderMarkdown(m.content) + (m.weather ? weatherHtml(m.weather) : '')));
    chat.classList.add('talking');
    $('#sugg').hidden = true;
  };

  $('#composer').addEventListener('submit', e => {
    e.preventDefault(); const i = $('#msg'); send(i.value); i.value = '';
  });
  $('#sugg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) send(b.textContent); });
  addEventListener('hashchange', () => {
    if (location.hash === '#chat' && pending) { send(pending); pending = ''; }
  });

  /* ---------- Idioma: se vuelve a pintar todo lo que tiene texto ---------- */
  // Lo ya conversado no se traduce.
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
    if (b && b.dataset.lang !== lang) { localStorage.lang = b.dataset.lang; setLang(b.dataset.lang); } // solo se guarda si el usuario elige
  });

  setLang(lang);
  greet();
  restore();

  // El router arranca al final, cuando Explorar, Guardados y el chat ya existen.
  addEventListener('hashchange', route);
  desktop.addEventListener('change', route);
  route();
}
