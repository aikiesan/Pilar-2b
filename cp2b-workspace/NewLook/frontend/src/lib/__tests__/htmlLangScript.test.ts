import { HTML_LANG_SCRIPT } from '@/lib/htmlLangScript';

/** Runs the script as the browser does, at `path`, and returns the language it leaves. */
function langAt(path: string): string {
  document.documentElement.removeAttribute('lang');
  window.history.pushState({}, '', path);
  new Function(HTML_LANG_SCRIPT)();
  return document.documentElement.lang;
}

afterEach(() => window.history.pushState({}, '', '/'));

it.each([
  ['/en', 'en'],
  ['/en/municipalities', 'en'],
  ['/pt-BR/map', 'pt-BR'],
  ['/pilar2b/pt-BR', 'pt-BR'],
  ['/pilar2b/en/map', 'en'],
])('names the language of %s', (path, lang) => {
  expect(langAt(path)).toBe(lang);
});

it.each(['/', '/entrar', '/pilar2b'])('leaves %s without a language, not a wrong one', (path) => {
  expect(langAt(path)).toBe('');
});
