export function browserOf(agent: string): { name: string; chromium: boolean; webkit: boolean } {
  const name = /Edg(e|A|iOS)?\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /(Firefox|FxiOS)\//.test(agent) ? 'Firefox' : /(Chrome|CriOS)\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '';
  const chromium = /Chrome\//.test(agent);
  return { name, chromium, webkit: !chromium && /AppleWebKit\//.test(agent) };
}
export function isMobile(nav: { userAgent?: string; maxTouchPoints?: number } = globalThis.navigator ?? {}): boolean {
  const agent = nav.userAgent ?? '';
  return /iPhone|iPad|iPod|Android|Mobile/i.test(agent) || (/Macintosh/.test(agent) && (nav.maxTouchPoints ?? 0) > 1);
}
