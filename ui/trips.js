/* Guardados: los viajes que el agente guardó con save_trip. Lógica sin DOM, para probarla con bun test.
   app.js solo conecta esto con los eventos y el HTML de la página. */
import { daysLabel, esc } from './explore.js';
import { dateLabel, translate } from './i18n.js';

/** @typedef {{ id: number, title: string, destination: string, days: number, notes: string | null, createdAt: string }} Trip */
/** @typedef {{ status: 'loading' | 'ready' | 'error', trips: Trip[] }} TripsState */

/** @param {Trip} t @param {number} n @param {string} lang */
const tripHtml = (t, n, lang) => `
  <article class="trip glass" style="animation-delay:${n * 60}ms">
    <div class="trip-top">
      <span class="tag lime">${esc(daysLabel(t.days, lang))}</span>
      <time datetime="${esc(t.createdAt)}">${esc(dateLabel(lang, t.createdAt))}</time>
      <button class="circ glass trip-del" data-del="${t.id}" aria-label="${esc(translate(lang, 'trip.delete'))}"><svg><use href="#i-trash"/></svg></button>
    </div>
    <h2>${esc(t.title)}</h2>
    <p class="loc"><svg><use href="#i-pin"/></svg>${esc(t.destination)}</p>
    ${t.notes ? `<p class="trip-notes">${esc(t.notes)}</p>` : ''}
    <a class="trip-ask" href="#chat" data-ask="${esc(t.destination)}">${esc(translate(lang, 'trip.again'))}<svg><use href="#i-arrow"/></svg></a>
  </article>`;

/** @param {TripsState} state @param {string} [lang] */
export const tripsHtml = ({ status, trips }, lang = 'es') => {
  /** @param {string} key */
  const empty = key => `<p class="empty">${esc(translate(lang, key))}</p>`;
  if (status === 'error') return empty('trips.error');
  if (trips.length) return trips.map((t, n) => tripHtml(t, n, lang)).join('');
  if (status === 'loading') return empty('trips.loading');
  return empty('trips.empty');
};

// Estado de la vista + llamadas a la API. render(state) se llama en cada cambio.
/** @param {{ fetch: typeof globalThis.fetch, render: (state: TripsState) => void }} deps */
export const createTrips = ({ fetch, render }) => {
  /** @type {TripsState} */
  const state = { status: 'loading', trips: [] };
  /** @param {Partial<TripsState>} changes */
  const update = changes => { Object.assign(state, changes); render(state); };

  const load = async () => {
    update({ status: 'loading' });
    try {
      const res = await fetch('/api/trips');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      update({ status: 'ready', trips: await res.json() });
    } catch {
      update({ status: 'error' });
    }
  };

  // Optimista: la tarjeta desaparece al instante; si el servidor falla, vuelve a su lugar.
  /** @param {number} id */
  const remove = async id => {
    const index = state.trips.findIndex(t => t.id === id);
    if (index === -1) return;
    const trip = state.trips[index];
    update({ trips: state.trips.filter(t => t !== trip) });
    try {
      const res = await fetch(`/api/trips/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      const trips = [...state.trips];
      trips.splice(Math.min(index, trips.length), 0, trip);
      update({ trips });
    }
  };

  return { state, load, remove };
};
