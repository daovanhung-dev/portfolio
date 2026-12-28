import copy from '../data/site-copy.json';

export type PublicLocale = 'vi' | 'en';
export type PublicCopyKey = keyof typeof copy.vi;

export function siteCopy(locale: PublicLocale, key: string, fallback?: string): string {
  const translated = (copy[locale] as Record<string, unknown>)[key];
  if (typeof translated === 'string' && translated.length > 0) return translated;
  const vietnamese = (copy.vi as Record<string, unknown>)[key];
  return typeof vietnamese === 'string' && vietnamese.length > 0 ? vietnamese : fallback ?? key;
}
