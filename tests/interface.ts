/** The interface by name, for the browser tests: what a visitor would reach through its lists. */
import type { Page } from '@playwright/test';

export const drawn = (page: Page) => page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry && window.__interface?.digicam.engine && !window.__interface.digicam.opening, null, { timeout: 90_000 });
export const useDevice = (page: Page, name: string) => page.evaluate(name => {
  const { digicam } = window.__interface!, e = digicam.engine!; digicam.wake(); digicam.open('devices'); digicam.syncView();
  // A film camera by its name, or one with that film in it.
  const film = e.film.devices(e.session).find(d => d.group === 'Film' && d.name.includes(name)); if (film && !digicam.rows().some(r => r.name.includes(name))) { digicam.closePage(); e.history.edit(() => e.film.useDevice(e.session, film.device)); e.changed(); return; }
  const row = digicam.rows().find(r => !r.head && r.name.includes(name));
  if (!row) throw Error('No camera ' + name); row.run!(); digicam.closePage(); digicam.syncView();
}, name);
/** Writes a setting as one step of undo. */
export const set = (page: Page, id: string, value: string | number | boolean) => page.evaluate(([id, value]) => {
  const { engine } = window.__interface!.digicam, c = engine!.control(id as string);
  if (!c || c.visibleWhen && !c.visibleWhen() || c.lockedWhen?.()) throw Error('Not to be had now: ' + id);
  engine!.history.edit(() => c.write!(value)); engine!.changed();
}, [id, value] as const);
export const read = (page: Page, id: string) => page.evaluate(id => window.__interface!.digicam.engine!.control(id)!.read!(), id);
export const shown = (page: Page, id: string) => page.evaluate(id => window.__interface!.digicam.engine!.control(id)!.visibleWhen?.() ?? true, id);
export const told = (page: Page) => page.evaluate(() => { const { digicam: d } = window.__interface!; return [d.fault?.text, d.told?.text, ...d.state()].filter(Boolean).join(' '); });
export const program = (page: Page, name: string) => page.evaluate(name => {
  const row = () => window.__interface!.digicam.rows({ id: 'gear', tab: 0, row: 0, top: 0 }).find(r => r.id === 'program')!;
  for (let i = 0; i < 6 && row().text !== name; i++) row().step!(1);
  if (row().text !== name) throw Error('No program ' + name);
}, name);
