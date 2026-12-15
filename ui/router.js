// #favoritos es Explorar con solo favoritos.
/** @type {Record<string, string>} */
export const PAGES = { inicio: 'inicio', explorar: 'explorar', favoritos: 'explorar', guardados: 'guardados', chat: 'chat' };

// En escritorio #chat no es una página: abre la ventana emergente sobre la vista actual (o Explorar).
/** @param {string} hash @param {{ desktop: boolean, current: string }} ctx */
export const resolveRoute = (hash, { desktop, current }) => {
  const asked = hash.replace(/^#/, '');
  const route = Object.hasOwn(PAGES, asked) ? asked : 'inicio';
  if (route === 'chat' && desktop) {
    const behind = current && current !== 'inicio' ? current : 'explorar';
    return { route: behind, page: PAGES[behind], openChat: true, replace: true };
  }
  return { route, page: PAGES[route], openChat: false, replace: false };
};
