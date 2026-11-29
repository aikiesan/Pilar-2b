/**
 * A translator and formatter over the real catalogs, for tests of pure text
 * builders (lib/profileText). next-intl itself is ESM and mocked in Jest, so
 * this resolves `{name}` placeholders the way the catalog's plain messages use
 * them; ICU plural/select is not needed by the strings it serves.
 */
import ptBR from '../../messages/pt-BR.json'
import en from '../../messages/en.json'
import type { TextFormatter, Translator } from '@/lib/profileText'

const CATALOGS: Record<string, unknown> = { 'pt-BR': ptBR, en }

function lookup(root: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined),
    root,
  )
}

export function translatorFor(locale: 'pt-BR' | 'en', namespace = 'municipality_profile'): Translator {
  const root = lookup(CATALOGS[locale], namespace)
  const t = ((key: string, values: Record<string, string | number> = {}) => {
    const template = lookup(root, key)
    if (typeof template !== 'string') throw new Error(`missing message ${namespace}.${key} (${locale})`)
    return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole))
  }) as Translator
  t.has = (key: string) => typeof lookup(root, key) === 'string'
  return t
}

export function formatterFor(locale: 'pt-BR' | 'en'): TextFormatter {
  return {
    number: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    list: (items, options) => new Intl.ListFormat(locale, { type: 'conjunction', ...options }).format(items),
  }
}

export function catalog(locale: 'pt-BR' | 'en'): Record<string, unknown> {
  return CATALOGS[locale] as Record<string, unknown>
}
