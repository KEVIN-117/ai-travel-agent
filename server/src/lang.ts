export const LANGS = ['es', 'en'] as const
export type Lang = (typeof LANGS)[number]
export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang)
