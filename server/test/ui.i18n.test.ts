// Internacionalización de la UI (ui/i18n.js): sin DOM.
import { describe, expect, test } from 'bun:test'
import { DICT, LANGS, dateLabel, detectLang, plural, translate } from '../../ui/i18n.js'

describe('diccionarios', () => {
  test('español e inglés tienen exactamente las mismas claves, ninguna vacía', () => {
    expect(LANGS).toEqual(['es', 'en'])
    const es = Object.keys(DICT.es).sort()
    expect(Object.keys(DICT.en).sort()).toEqual(es)
    for (const lang of LANGS) for (const key of es) expect((DICT as any)[lang][key].trim()).not.toBe('')
  })
})

describe('translate', () => {
  test('devuelve el texto del idioma y reemplaza {parámetros}', () => {
    expect(translate('es', 'type.flight')).toBe('Vuelos')
    expect(translate('en', 'type.flight')).toBe('Flights')
    expect(translate('en', 'chat.labelNamed', { name: 'Hermes' })).toBe('Chat with Hermes')
  })

  test('idioma desconocido → español; clave desconocida → la clave', () => {
    expect(translate('fr', 'type.flight')).toBe('Vuelos')
    expect(translate('en', 'no.existe')).toBe('no.existe')
  })
})

describe('plural', () => {
  test('singular y plural en cada idioma', () => {
    expect(plural('es', 'days', 1)).toBe('1 día')
    expect(plural('es', 'days', 3)).toBe('3 días')
    expect(plural('en', 'days', 1)).toBe('1 day')
    expect(plural('en', 'days', 3)).toBe('3 days')
  })
})

describe('dateLabel', () => {
  test('fecha de SQLite → fecha legible en cada idioma', () => {
    expect(dateLabel('es', '2026-12-14 10:00:00')).toBe('14 dic 2026')
    expect(dateLabel('en', '2026-12-14 10:00:00')).toBe('Dec 14, 2026')
    expect(dateLabel('en', 'algo raro')).toBe('algo raro')
  })
})

describe('detectLang', () => {
  test('gana el idioma guardado; si no, el del navegador; si no, español', () => {
    expect(detectLang({ stored: 'en', languages: ['es-BO'] })).toBe('en')
    expect(detectLang({ stored: null, languages: ['fr-FR', 'en-US'] })).toBe('en')
    expect(detectLang({ stored: 'xx', languages: ['de'] })).toBe('es')
    expect(detectLang({})).toBe('es')
  })
})
