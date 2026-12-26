/**
 * The browser's name and engine. Chromium keeps a list of hosts whose graphics crashed, which a page cannot lift by reloading itself;
 * WebKit gives a page no second device, so there only a reload helps. On iOS every browser is WebKit, whatever its name.
 */
export function browserOf(agent: string): { name: string; chromium: boolean; webkit: boolean } {
  const name = /Edg(e|A|iOS)?\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /(Firefox|FxiOS)\//.test(agent) ? 'Firefox' : /(Chrome|CriOS)\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '';
  const chromium = /Chrome\//.test(agent);
  return { name, chromium, webkit: !chromium && /AppleWebKit\//.test(agent) };
}
/** A phone or a tablet; an iPad says it is a Mac, but has fingers. */
export function isMobile(nav: { userAgent?: string; maxTouchPoints?: number } = globalThis.navigator ?? {}): boolean {
  const agent = nav.userAgent ?? '';
  return /iPhone|iPad|iPod|Android|Mobile/i.test(agent) || (/Macintosh/.test(agent) && (nav.maxTouchPoints ?? 0) > 1);
}
