import { locales } from '@/config/i18n';

/**
 * Inline script for <head>: names the page's language from its address before
 * the page is drawn. The root layout sits above the [locale] segment, so it
 * cannot write `lang` in the HTML; <HtmlLang> sets it only once React runs,
 * which on a slow device left screen readers without a language until then.
 */
export const HTML_LANG_SCRIPT =
  `(function(m){if(m)document.documentElement.lang=m[1]})` +
  `(location.pathname.match(/\\/(${locales.join('|')})(?=\\/|$)/))`;
