/** The camera: its parts and values in a column at the left, what one of them can be beside it, and the viewfinder. It comes with the engine. */
import type { Digicam, Dir, Duty } from './digicam';
import { METER, ROW, meter, room, tabRow, type Frame, type Laid } from './paint';
import type { Row } from './rows';
import { BLACK, GREEN, WHITE, fit, measure, type Dots } from './screen';
import type { Icon } from './dots';

/** What stands for each line. */
const SMALL: Record<string, Icon> = { device: 'small-body', 'slot-body': 'small-body', 'slot-lens': 'small-lens', 'slot-stock': 'small-film', filters: 'small-film', program: 'small-exposure', displayGainMult: 'small-exposure', exposureTimeSec: 'small-clock', filmSeconds: 'small-clock',
  apertureDiameterM: 'small-lens', filmAperture: 'small-lens', focalLength_mm: 'small-lens', digitalZoom: 'small-lens', iso: 'small-film', filmTracking: 'small-turn', stackCount: 'small-stack' };
const GROUPS = ['Looks', 'Telescopes', 'Film', 'Other'];

export class CameraPage {
  /** The choice stands beside the column; where there is no room it is a page of its own. */ open = false;
  constructor(private readonly m: Digicam) {}

  rows(): Row[] {
    const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), group = e.film.devices(S).find(d => d.inUse)?.group ?? 'Looks', tab = Math.max(0, GROUPS.indexOf(group));
    const part = (slot: 'body' | 'lens' | 'stock', name: string): Row => ({ id: 'slot-' + slot, name, text: e.film.partName(S, slot), run: () => m.open('parts', { slot, beside: true, row: Math.max(0, e.film.parts(S, slot).findIndex(p => p.inUse)) }), does: 'Change' });
    const inGroup = e.film.devices(S).filter(d => d.group === group), device: Row = { id: 'device', name: 'Camera', text: film ? e.film.partName(S, 'body') : e.film.deviceInUse(S), run: () => m.open('devices', { tab, beside: true, row: Math.max(0, inGroup.findIndex(d => d.inUse)) }), does: 'Change' };
    const gear = film ? [device, part('lens', 'Lens'), part('stock', 'Film')] : [device, { id: 'filters', name: 'Filters', text: e.film.steps(S).find(s => s.id === 'Filters')?.text.replace(/\bf\d+[a-z]+\b/g, t => t.toUpperCase()) ?? '', run: () => m.open('colours'), does: 'Change' }];
    const values = m.from(['exposureTimeSec', 'filmSeconds', 'filmTracking', 'stackCount', 'apertureDiameterM', 'filmAperture', 'iso', 'displayGainMult', 'focalLength_mm', 'digitalZoom']).filter(r => !r.held).slice(0, 5).map(r => r.id === 'stackCount' ? { ...r, text: 'x' + r.text } : r);
    return [...gear, m.programRow(), ...values, { id: 'all', name: 'All settings', run: () => m.open('gear'), does: 'Open' }];
  }
  get at() { return this.m.camRow % this.rows().length; }
  get now(): Row | undefined { return this.rows()[this.at]; }
  choose(i: number) { if (this.m.page?.beside) this.m.closePage(); this.m.camRow = i; this.m.touch(); }
  duty(): Record<Dir, Duty> {
    const m = this.m, rows = this.rows(), r = rows[this.at]!, go = (d: number) => () => { m.camRow = (this.at + d + rows.length) % rows.length; m.sound('move'); m.touch(); }, list = !r.step && r.run && r.id !== 'all';
    const step = (d: number, name: string): Duty => [name, r.step ? again => r.step!(d, again) : null, 'detent'];
    return { up: m.observe!.on ? ['Night', () => m.turn('time')] : ['', go(-1)], down: ['Next', go(1)], left: step(-1, r.share !== undefined ? 'Less' : ''), right: list ? ['Change', () => r.run!()] : step(1, r.share !== undefined ? 'More' : r.step ? 'Change' : ''),
      set: r.id === 'all' ? ['Open', () => m.open('gear')] : ['Take', () => m.heard(m.shoot(), 'No picture')] };
  }

  draw(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, c = m.taking ? GREEN : WHITE, X1 = f.W - 13, Y1 = f.H - 13;
    for (const [x, y, a, b] of [[12, 12, 1, 1], [X1, 12, -1, 1], [12, Y1, 1, -1], [X1, Y1, -1, -1]] as const) { d.line(x, y, x + 10 * a, y, c); d.line(x, y, x, y + 10 * b, c); }
    const mx = Math.round(f.W / 2), my = Math.round(f.H / 2), rows = this.rows(), left = f.narrow ? 8 : 25, foot = f.narrow ? f.bottom : f.H - 44, high = rows.length * ROW, top = Math.max(26, Math.min(f.narrow ? my + 40 : my - Math.round(high / 2) + 4, foot - high)), most = Math.min(150, f.W - left - 26), x = left + 19;
    const texts = rows.map(r => fit(SMALL[r.id] ? r.text || r.name : r.name + (r.text ? ' ' + r.text : ''), most - (r.share !== undefined ? METER + 10 : 0))), beside = x + Math.max(...texts.map(t => measure(t))) + 22;
    this.open = !!m.page?.beside && !f.narrow && f.right - beside >= 130;
    if (m.page && !this.open) return;
    if (!m.page) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) { d.line(mx + a * 24, my + b * 17, mx + a * 17, my + b * 17, c); d.line(mx + a * 24, my + b * 17, mx + a * 24, my + b * 10, c); }
      if (m.exposure) d.textMid(fit(m.exposure, f.W - 20), mx, my + 24, c);
    }
    rows.forEach((r, i) => {
      const y = top + i * ROW, on = i === this.at, icon = SMALL[r.id], text = texts[i]!, w = measure(text);
      if (y > foot - 9) return;
      if (icon) d.icon(icon, left, y - 2);
      if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(text, x, y, BLACK); } else d.text(text, x, y);
      laid.zones.push({ id: 'quick-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: left - 3, y: y - 5, w: w + 26, h: ROW - 1, on, act: () => { const again = this.at === i && !m.page; this.choose(i); if (r.id === 'all' || again && r.run) r.run!(); } });
      // The slider stands beside the lit value only: the others are read, not turned.
      if (on && r.share !== undefined && !m.page) {
        const at = x + w + 10;
        meter(d, at, y, r.share, false);
        if (r.set) laid.zones.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: at - 2, y: y - 5, w: METER + 4, h: ROW - 1, act: () => {}, slide: (sx, _y, again) => { r.set!(Math.min(1, Math.max(0, (sx * (METER + 4) - 4) / (METER - 4))), again); m.stirred(); } });
      }
    });
    if (this.open) this.choice(d, f, laid, beside, top, foot);
  }
  /** What the lit line can be, from the height of the column down; the present one is green. */
  private choice(d: Dots, f: Frame, laid: Laid, x: number, top: number, foot: number) {
    const m = this.m, p = m.page!, rows = m.rows(), tabs = m.tabs(), begun = laid.zones.length, wide = Math.min(210, f.right - x), names = Math.max(0, ...rows.map(r => measure(r.name)));
    if (tabs.length) { const all = tabs.reduce((n, t) => n + measure(t) + 11, -11); laid.bars = [tabRow(d, tabs, p.tab, p.row === -1, top - 22, 'tab', { ...f, right: x + Math.min(all, wide) }, wide + 20, laid.zones, (by, to) => m.tab(by, to))]; }
    const fits = Math.max(1, Math.floor((foot - top) / ROW));
    if (p.row >= 0) { if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1; }
    p.top = Math.min(Math.max(0, p.top), Math.max(0, rows.length - fits));
    if (p.top > 0) d.icon('tri-up', x - 11, top + 1, WHITE);
    if (p.top + fits < rows.length) d.icon('tri-down', x - 11, top + (fits - 1) * ROW + 2, WHITE);
    rows.slice(p.top, p.top + fits).forEach((r, k) => {
      const i = p.top + k, y = top + k * ROW, name = fit(r.name, wide), w = measure(name), image = r.image?.(), side = x + names + 10;
      if (i === p.row) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); } else d.text(name, x, y, r.lit ? GREEN : WHITE);
      if (r.text && !image) d.text(fit(r.text, f.right - x - w - 8), x + w + 8, y);
      if (image && side + 24 < f.right) d.insets.push({ image, x: side, y: y - 3, w: 24, h: 14 });
      laid.zones.push({ id: 'row-' + r.id, label: r.name, x: x - 4, y: y - 5, w: w + 8, h: ROW - 1, on: r.lit, act: () => { m.choose(i); m.press('set'); } });
    });
    const own = laid.zones.slice(begun), right = Math.max(...own.map(z => z.x + z.w)); laid.list = { x: x - 14, y: top - 6, w: right - x + 14, h: foot - top + 6 };
    laid.areas.push(room(laid.list));
  }
}
