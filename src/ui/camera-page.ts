/** The camera: its parts and values in a column at the left, what one of them can be beside it, and the viewfinder. It comes with the engine. */
import type { WhiteTorch } from '../engine/light/carried-lamps';
import { TORCH } from '../photometric/export';
import type { Digicam, Dir, Duty } from './digicam';
import { gauge } from './over';
import { METER, ROW, meter, room, tabRow, type Frame, type Laid } from './paint';
import type { Row } from './rows';
import { grouped } from './say';
import { BLACK, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';
import type { Icon } from './dots';

/** What stands for each line. */
const SMALL: Record<string, Icon> = { device: 'small-body', 'slot-body': 'small-body', 'slot-lens': 'small-lens', 'slot-stock': 'small-film', filters: 'small-film', program: 'small-exposure', displayGainMult: 'small-exposure', exposureTimeSec: 'small-clock', filmSeconds: 'small-clock',
  apertureDiameterM: 'small-lens', filmAperture: 'small-lens', focalLength_mm: 'small-lens', digitalZoom: 'small-lens', iso: 'small-film', filmTracking: 'small-turn', stackCount: 'small-stack', drawn: 'small-film' };
/** One light is grey, two are warm and cold, three the colours of the screen. */
const STRIPS = [[], ['#d6d9dc'], ['#f08a3c', '#4a9be8'], ['#e8483c', '#58c070', '#4a7ef0']].map(l => l.map(c => ink(c)));
/** Width of what stands at the end of a line: a strip of colours or a picture. */
const SIDE = 42;
const WEAR = ['filmDust', 'filmHair', 'filmScratches'];
const GROUPS = ['Looks', 'Telescopes', 'Film', 'Other'];

export class CameraPage {
  /** The choice stands beside the column; where there is no room it is a page of its own. */ open = false;
  constructor(private readonly m: Digicam) {}

  rows(): Row[] {
    const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), group = e.film.devices(S).find(d => d.inUse)?.group ?? 'Looks', tab = Math.max(0, GROUPS.indexOf(group));
    const part = (slot: 'body' | 'lens' | 'stock', name: string): Row => ({ id: 'slot-' + slot, name, text: e.film.partName(S, slot), run: () => m.open('parts', { slot, beside: true, row: Math.max(0, e.film.parts(S, slot).findIndex(p => p.inUse)) + Number(slot === 'stock') }), does: 'Change' });
    const inGroup = e.film.devices(S).filter(d => d.group === group), device: Row = { id: 'device', name: 'Camera', text: film ? e.film.partName(S, 'body') : e.film.deviceInUse(S), run: () => m.open('devices', { tab, beside: true, row: Math.max(0, inGroup.findIndex(d => d.inUse)) + Number(group === 'Film') }), does: 'Change' };
    const gear = film ? [device, part('lens', 'Lens'), part('stock', 'Film')] : [device, { id: 'filters', name: 'Filters', text: e.film.steps(S).find(s => s.id === 'Filters')?.text.replace(/\bf\d+[a-z]+\b/g, t => t.toUpperCase()) ?? '', run: () => m.open('colours'), does: 'Change' }];
    // A drawn look has its own line, in place of the values that stand there otherwise.
    const drawn = m.drawing!.line(), values = m.from(['exposureTimeSec', 'filmSeconds', 'filmTracking', 'stackCount', 'apertureDiameterM', 'filmAperture', 'iso', 'displayGainMult', 'focalLength_mm', 'digitalZoom']).filter(r => !r.held).slice(0, Math.max(0, 3 - gear.length)).map(r => r.id === 'stackCount' ? { ...r, text: 'x' + r.text } : r);
    return [...gear, m.programRow(), ...drawn.length ? drawn : values, { id: 'all', name: 'All settings', run: () => m.open('gear'), does: 'Open' }];
  }
  /** The first of the films: none of them, each scene in its own. */
  automatic(): Row {
    const m = this.m, e = m.engine!, S = e.session;
    return { id: 'film-automatic', name: 'Automatic', lit: e.film.automatic(S), does: 'Use', run: () => { m.sound('ok'); e.history.edit(() => e.film.useAutomatic(S)); S.customBands = [...S.obs.bandIds]; e.changed(); m.touch(); } };
  }
  /** What a film camera is set to, on its one page: its stops, and how much light and wear got at the film. */
  onFilm(): Row[] {
    const m = this.m, e = m.engine!; if (!e.film.onFilm(e.session)) return [];
    return [...m.from(['filmAperture', 'filmSeconds', 'filmLeak']), ...this.wear(), ...m.from(['filmTracking'])];
  }
  /** The flashlight: on or off, and while it is on how bright, how wide and how warm. Only where something can be near. */
  lamp(): Row[] {
    const m = this.m, e = m.engine!, t = e.torch, white = t && 'lumens' in t ? t : null; if (!e.system) return [];
    const flip = () => { e.lightTorch(!e.torch); m.sound('ok'); m.touch(); }, put = (set: Partial<WhiteTorch>) => { e.history.edit(() => e.lightTorch(true, set)); e.changed(); m.touch(); };
    const other = () => put({ kelvin: white && white.kelvin >= 4000 ? 2900 : 5000 });
    const line = (id: 'lumens' | 'degrees', name: string, text: string, log: boolean, d: number): Row => { const [lo, hi] = TORCH[id], v = id === 'lumens' ? white!.lumens : t!.degrees, share = log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo), to = (s: number) => { const x = Math.min(1, Math.max(0, s)), n = log ? lo * (hi / lo) ** x : lo + (hi - lo) * x; put({ [id]: log ? Number(n.toPrecision(2)) : Math.round(n) }); }; return { id: 'torch-' + id, name, text, share, step: k => to(share + k * d), set: to }; };
    return [{ id: 'torch', name: 'Flashlight', text: t ? 'On' : 'Off', step: flip, run: flip, does: t ? 'Off' : 'On' },
      ...t ? [...white ? [line('lumens', 'Brightness', grouped(white.lumens) + ' lm', true, .05)] : [], line('degrees', 'Width', t.degrees + '°', false, .04), { id: 'torch-colour', name: 'Bulb', text: !white ? 'Infrared' : white.kelvin < 4000 ? 'Warm' : 'White', step: other, run: other, does: '' } as Row] : []];
  }
  /** Dust, hair and scratches together; each has its own line under Exposure or Process. */
  private wear(): Row[] {
    const m = this.m, e = m.engine!, all = WEAR.map(id => e.control(id)).filter(c => c && (c.visibleWhen?.() ?? true)); if (all.length < WEAR.length) return [];
    const now = all.reduce((s, c) => s + Number(c!.read!()), 0) / all.length, put = (v: number) => { const to = Math.round(20 * Math.min(1, Math.max(0, v))) / 20; e.history.edit(() => { for (const c of all) c!.write!(to); }); e.changed(); m.touch(); };
    return [{ id: 'wear', name: 'Wear', text: Math.round(100 * now) + ' %', share: now, step: d => put(now + d * .05), set: put }];
  }
  /** Four lines; the way to all the others only shows once one has stepped past them. */
  private seen(): Row[] { const all = this.rows(); return this.now?.id === 'all' ? all : all.slice(0, -1); }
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
    const mx = Math.round(d.w / 2), my = Math.round(d.h / 2), rows = this.seen(), left = f.from + (f.narrow ? 8 : 25), foot = f.narrow ? f.bottom : f.H - 44, high = rows.length * ROW, top = Math.max(26, Math.min(f.narrow ? my + 40 : my - Math.round(high / 2) + 4, foot - high)), most = Math.min(150, f.W - left - 26), x = left + 19;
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
    if (!this.open) return;
    // Which light a telescope takes, over the wheel; the list ends beside it.
    const light = m.page?.id === 'devices' && GROUPS[m.page.tab] === 'Telescopes' && f.H >= 330 && f.right - beside >= 250;
    if (light) gauge(d, m, m.engine!, f, laid, true);
    this.choice(d, f, laid, beside, light);
  }
  /** What the lit line can be, at the right as every list; the present one is green. `least`: how far to the left it may come. */
  private choice(d: Dots, f: Frame, laid: Laid, least: number, light: boolean) {
    const m = this.m, p = m.page!, rows = m.rows(), tabs = m.tabs(), begun = laid.zones.length, right = light ? f.right - 32 : f.right, top = light ? f.top + 10 : tabs.length ? f.top + 7 : f.top - 17, foot = f.bottom;
    if (tabs.length) laid.bars = [tabRow(d, tabs, p.tab, p.row === -1, f.top - 18, 'tab', f, Math.min(250, f.right - least), laid.zones, (by, to) => m.tab(by, to))];
    const fits = Math.max(1, Math.floor((foot - top) / ROW)), pictured = rows.some(r => r.bands || r.image), end = pictured ? right - SIDE - 7 : right;
    if (p.row >= 0) { if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1; }
    p.top = Math.min(Math.max(0, p.top), Math.max(0, rows.length - fits));
    let from = end;
    rows.slice(p.top, p.top + fits).forEach((r, k) => {
      const i = p.top + k, y = top + k * ROW, name = fit(r.name, end - least), w = measure(name), x = end - w, side = right - SIDE, strip = STRIPS[Math.min(3, r.bands ?? 0)]!, image = r.image?.();
      if (i === p.row) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); } else d.text(name, x, y, r.lit ? GREEN : WHITE);
      if (r.text && !pictured && x - 7 - least > 20) d.textEnd(fit(r.text, x - 7 - least), x - 7, y, GREY);
      strip.forEach((c, n) => d.rect(side + Math.round(n * SIDE / strip.length), y, Math.ceil(SIDE / strip.length), 7, c));
      if (r.image) { if (image) d.insets.push({ image, x: side + 1, y: y - 3, w: SIDE - 2, h: 13 }); d.frame(side, y - 4, SIDE, 15, i === p.row ? WHITE : GREY); }
      from = Math.min(from, x); laid.zones.push({ id: 'row-' + r.id, label: r.name, x: x - 4, y: y - 5, w: right - x + 8, h: ROW - 1, on: r.lit, act: () => { m.choose(i); m.press('set'); } });
    });
    if (p.top > 0) d.icon('tri-up', from - 12, top + 1, WHITE);
    if (p.top + fits < rows.length) d.icon('tri-down', from - 12, top + (fits - 1) * ROW + 2, WHITE);
    const own = laid.zones.slice(begun), x = Math.min(...own.map(z => z.x)); laid.list = { x: x - 14, y: top - 6, w: right - x + 18, h: foot - top + 6 };
    laid.areas.push(room(laid.list));
  }
}
