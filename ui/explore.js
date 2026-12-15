/* Explorar: lógica de la pantalla sin DOM, para poder probarla con bun test.
   app.js solo conecta esto con los eventos y el HTML de la página. */

/** @typedef {{ id: number, type: string, name: string, place: string, days: number, image: string, favorite: boolean }} Package */
/** @typedef {{ status: 'loading' | 'ready' | 'error', filter: string, query: string, favorites?: boolean, packages: Package[] }} ExploreState */

import { plural, translate } from './i18n.js';

// Chips de Explorar. El texto sale del diccionario (type.* en plural para el chip, tag.* en singular para la tarjeta).
export const TYPES = ['all', 'flight', 'hotel', 'tour'];
/** @param {string} id @param {string} [lang] */
export const typeLabel = (id, lang = 'es') => translate(lang, `type.${id}`);

/** @param {unknown} s */
export const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** @param {string} type @param {string} lang */
const label = (type, lang) => translate(lang, `tag.${type}`);
/** @param {number} n @param {string} [lang] */
export const daysLabel = (n, lang = 'es') => plural(lang, 'days', n);

// GET /api/packages con los filtros que tengan valor.
/** @param {{ filter: string, query: string, favorites?: boolean }} filters */
export const packagesUrl = ({ filter, query, favorites }) => {
  const params = new URLSearchParams();
  if (filter && filter !== 'all') params.set('type', filter);
  if (query?.trim()) params.set('q', query.trim());
  if (favorites) params.set('favorites', '1');
  const qs = params.toString();
  return '/api/packages' + (qs ? `?${qs}` : '');
};

/** @param {Package} p @param {number} n @param {string} lang */
const cardHtml = (p, n, lang) => `
  <article class="card" style="animation-delay:${n * 60}ms">
    <img src="assets/${esc(p.image)}" alt="" loading="lazy">
    <div class="card-top">
      <span class="tag glass">${esc(translate(lang, 'tag.ai'))}</span>
      <span class="tag glass">${esc(daysLabel(p.days, lang))}</span>
      <span class="tag lime">${esc(label(p.type, lang))}</span>
      <button class="circ glass fav${p.favorite ? ' on' : ''}" data-fav="${p.id}"
        aria-label="${esc(translate(lang, 'card.fav'))}" aria-pressed="${p.favorite}"><svg><use href="#i-heart"/></svg></button>
    </div>
    <div class="card-bot">
      <div>
        <p class="loc"><svg><use href="#i-pin"/></svg>${esc(p.place)}</p>
        <h2>${esc(p.name)}</h2>
      </div>
      <a class="go" href="#chat" data-ask="${esc(p.name)}" aria-label="${esc(translate(lang, 'card.ask'))}"><svg><use href="#i-pin"/></svg></a>
    </div>
  </article>`;

// Mientras carga se dejan las tarjetas que ya había, para que no parpadee al escribir.
/** @param {ExploreState} state @param {string} [lang] */
export const cardsHtml = ({ status, query, favorites, packages }, lang = 'es') => {
  /** @param {string} key @param {Record<string, string>} [params] */
  const empty = (key, params) => `<p class="empty">${esc(translate(lang, key, params))}</p>`;
  if (status === 'error') return empty('explore.error');
  if (packages.length) return packages.map((p, n) => cardHtml(p, n, lang)).join('');
  if (status === 'loading') return empty('explore.loading');
  if (query) return empty('explore.noMatch', { query });
  return empty(favorites ? 'explore.noFavorites' : 'explore.empty');
};

// Estado de la pantalla + llamadas a la API. render(state) se llama en cada cambio.
/** @param {{ fetch: typeof globalThis.fetch, render: (state: ExploreState) => void }} deps */
export const createExplore = ({ fetch, render }) => {
  /** @type {ExploreState} */
  const state = { status: 'loading', filter: 'all', query: '', favorites: false, packages: [] };
  let latest = 0; // solo vale la respuesta de la última búsqueda

  /** @param {Partial<ExploreState>} changes */
  const update = changes => { Object.assign(state, changes); render(state); };

  const load = async () => {
    const id = ++latest;
    update({ status: 'loading' });
    try {
      const res = await fetch(packagesUrl(state));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const packages = await res.json();
      if (id === latest) update({ status: 'ready', packages });
    } catch {
      if (id === latest) update({ status: 'error' });
    }
  };

  /** @param {string} filter */
  const setFilter = filter => { state.filter = filter; return load(); };
  /** @param {string} query */
  const setQuery = query => { state.query = query.trim(); return load(); };
  /** @param {boolean} on */
  const setFavoritesOnly = on => { state.favorites = on; return load(); };

  // Optimista: el corazón cambia al instante; si el servidor falla, vuelve atrás.
  // En modo favoritos, quitar el corazón saca la tarjeta (y la devuelve a su lugar si falla).
  /** @param {number} id */
  const toggleFavorite = async id => {
    const index = state.packages.findIndex(p => p.id === id);
    if (index === -1) return;
    const pkg = state.packages[index];
    const favorite = !pkg.favorite;
    const hide = state.favorites && !favorite;
    /** @param {boolean} value */
    const set = value => {
      pkg.favorite = value;
      if (hide) {
        if (value) state.packages.splice(Math.min(index, state.packages.length), 0, pkg);
        else state.packages = state.packages.filter(p => p !== pkg);
      }
      render(state);
    };
    set(favorite);
    try {
      const res = await fetch(`/api/favorites/${id}`, { method: favorite ? 'PUT' : 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      set(!favorite);
    }
  };

  return { state, load, setFilter, setQuery, setFavoritesOnly, toggleFavorite };
};
