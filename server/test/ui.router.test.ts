// Router de la UI (ui/router.js): qué vista mostrar para cada hash, sin DOM.
import { describe, expect, test } from 'bun:test'
import { resolveRoute } from '../../ui/router.js'

describe('resolveRoute', () => {
  test('cada ruta muestra su vista; #favoritos es Explorar', () => {
    expect(resolveRoute('#explorar', { desktop: false, current: '' })).toEqual({ route: 'explorar', page: 'explorar', openChat: false, replace: false })
    expect(resolveRoute('#favoritos', { desktop: true, current: '' })).toMatchObject({ route: 'favoritos', page: 'explorar' })
    expect(resolveRoute('#guardados', { desktop: false, current: '' })).toMatchObject({ route: 'guardados', page: 'guardados' })
  })

  test('un hash vacío o desconocido va a Inicio', () => {
    for (const hash of ['', '#', '#nada', '#constructor']) {
      expect(resolveRoute(hash, { desktop: false, current: '' })).toMatchObject({ route: 'inicio', page: 'inicio', openChat: false })
    }
  })

  test('en móvil, #chat es una página', () => {
    expect(resolveRoute('#chat', { desktop: false, current: 'guardados' })).toEqual({ route: 'chat', page: 'chat', openChat: false, replace: false })
  })

  test('en escritorio, #chat abre la ventana emergente sobre la vista actual y reemplaza el hash', () => {
    expect(resolveRoute('#chat', { desktop: true, current: 'guardados' })).toEqual({ route: 'guardados', page: 'guardados', openChat: true, replace: true })
    expect(resolveRoute('#chat', { desktop: true, current: 'favoritos' })).toEqual({ route: 'favoritos', page: 'explorar', openChat: true, replace: true })
  })

  test('en escritorio, #chat desde Inicio (o al entrar directo) abre la ventana sobre Explorar', () => {
    for (const current of ['', 'inicio']) {
      expect(resolveRoute('#chat', { desktop: true, current })).toEqual({ route: 'explorar', page: 'explorar', openChat: true, replace: true })
    }
  })
})
