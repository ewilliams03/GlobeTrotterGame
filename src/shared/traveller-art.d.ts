// Types for traveller-art.js (plain JS so the design page can share the same drawing code).
export type LookParts = Record<string, number>;
export const SKIN: string[];
export const HAIRC: string[];
export const PAL: string[];
export const BG: string[];
export const SKIN_NAMES: string[];
export const HAIRC_NAMES: string[];
export const PAL_NAMES: string[];
export const BG_NAMES: string[];
/** [key, label, colours or named options] in look order. */
export const PARTS: [string, string, unknown][];
/** Option keys (or colours) of a part. */
export function opts(key: string): string[];
/** Display names (or colours) of a part's options. */
export function names(key: string): string[];
export const DEFAULT: LookParts;
export function travellerMarkup(look: LookParts, square?: boolean): string;
export function randomLook(rnd?: () => number): LookParts;
