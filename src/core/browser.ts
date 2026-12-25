/**
 * The browser's name and engine. Chromium keeps a list of hosts whose graphics crashed, which a page cannot lift by reloading itself;
 * WebKit gives a page no second device, so there only a reload helps. On iOS every browser is WebKit, whatever its name.
 */
export function browserOf(agent: string): { name: string; chromium: boolean; webkit: boolean } {
  const name = /Edg(e|A|iOS)?\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /(Firefox|FxiOS)\//.test(agent) ? 'Firefox' : /(Chrome|CriOS)\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '';
  const chromium = /Chrome\//.test(agent);
  return { name, chromium, webkit: !chromium && /AppleWebKit\//.test(agent) };
}
