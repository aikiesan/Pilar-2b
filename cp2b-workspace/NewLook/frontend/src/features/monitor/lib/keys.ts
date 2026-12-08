/**
 * Codes that arrive from the API as plain strings (crop codes, UF letters)
 * narrowed to the catalog's own keys, for next-intl's typed `t`. The cast is
 * guarded at every call site by `t.has(...)`, which falls back to the raw code.
 */
import type en from '../../../../messages/en.json'

type Monitor = (typeof en)['monitor']
export type CropKey = keyof Monitor['crops'] & string
export type UfKey = keyof Monitor['uf'] & string

export const cropKey = (code: string) => code as CropKey
export const ufKey = (code: string) => code as UfKey
