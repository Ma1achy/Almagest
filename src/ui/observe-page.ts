/** Observing from the ground of a world: what an eye or the present camera makes of the thing in view, and its night from dusk to dawn. It comes with the engine. */
import { instrumentFor } from '../engine/camera/camera-state';
import { currentGraph } from '../engine/camera/graph/observe';
import type { Gear } from '../observe/gear';
import { WAVES, spectrum } from '../observe/light';
import { byCamera, byEye, plan, type Lamp, type NightPlan, type Sky } from '../observe/ours';
import { REGISTERED_BANDS } from '../makers/galaxy/spectra';
import { steps } from '../universe/clock';
import type { Digicam, Dir, Duty } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { brackets, toDots } from './over';
import { tabRow, type Frame, type Laid } from './paint';
import * as say from './say';
import { AMBER, GREEN, WHITE, measure, type Dots } from './screen';

const SIGHTS = ['Eye', 'Likely', 'Ideal'];
/** The present camera as the observing code knows one. Film has no count of electrons, so it has none; neither has a camera whose light lies outside 320 to 1100 nm. */
export function gearOf(e: Engine): Gear | null {
  const o = e.session.obs; if (e.film.onFilm(e.session)) return null;
  const hw = instrumentFor(o), qe = o.bandIds.map((id, i) => {
    const b = REGISTERED_BANDS.find(x => x.id === id), mid = (b?.effectiveWavelengthUm ?? 0) * 1000, half = mid * (hw.filterFracBandwidth ?? .2) / 2;
    return spectrum(nm => mid && Math.abs(nm - mid) <= half ? hw.qeBands[i] ?? hw.qeBands[0]! : 0);
  });
  if (!qe.some(q => q.some(x => x > 0)) || !WAVES.length) return null;
  return { name: e.film.deviceInUse(e.session), longestS: 3600, mount: { kind: 'tracked' }, optics: { apertureM: o.apertureDiameterM ?? hw.apertureDiameterM, focalM: hw.focalLengthM, obstruction: hw.centralObstructionRatio, transmission: 1, blurUm: 0 },
    sensor: { name: '', width: 4096, height: 4096, pixelUm: hw.pixelSizeUm, qe: qe as unknown as Gear['sensor']['qe'], gains: [{ label: '', readE: hw.readNoiseElectrons, fullE: hw.fullWellElectrons, ePerStep: hw.gainEPerAdu }], bits: 16, offset: 0, darkE: hw.darkCurrentEPerSec, darkAtC: 20, darkDoublesC: 6, cooledC: 20, uneven: .005 } };
}
export class ObservePage {
  private device: { likely?: ReturnType<Engine['film']['devices']>[number] } = {};
  private kept: { key: string; line: string; good: boolean; lamp: Lamp } | null = null;
  private night: { key: string; plan: NightPlan | null } | null = null;
  /** The thing last looked at; the night is about it. */ id: string | null = null;
  constructor(private readonly m: Digicam) {}
  /** On the ground, in the camera or with the clock, nothing lying over the scene. */
  get on(): Sky | null { const m = this.m, e = m.engine!; return (m.mode === 'camera' || m.mode === 'time') && !m.page && !m.measure && !e.mapped && !e.trip ? e.sky() : null; }
  private target(sky: Sky) {
    const up = new Set(sky.lamps(0).filter(l => l.altDeg > -l.wide / 2).map(l => l.id)), e = this.m.engine!, c = e.session.camera, all = e.targets().filter(t => t.at && up.has(t.id)), off = (t: typeof all[number]) => Math.hypot(t.at![0] - c.width / 2, t.at![1] - c.height / 2);
    const t = all.find(x => x.id === this.m.aim) ?? all.filter(x => off(x) < c.height * .3).sort((a, b) => off(a) - off(b))[0]; if (t) this.id = t.id; return t ?? null;
  }
  get sight(): number { const g = currentGraph(this.m.engine!.session.obs).device; return 'look' in g && g.look === 'eye' ? 0 : 'ideal' in g && g.ideal && !('look' in g && g.look) ? 2 : 1; }
  /** Eye and Ideal are cameras of their own; Likely is the one that was there before. */
  look(to: number) {
    const m = this.m, e = m.engine!, S = e.session, all = e.film.devices(S), now = all.find(d => d.inUse); if (this.sight === 1 && now) this.device.likely = now;
    const d = to === 0 ? all.find(x => 'look' in x.device && x.device.look === 'eye') : to === 2 ? all.find(x => x.name === 'Ideal space camera') : this.device.likely ?? all.find(x => x.group === 'Telescopes');
    if (!d) { m.sound('no'); return; } m.sound('ok'); e.history.edit(() => e.film.useDevice(S, d.device)); e.changed(); m.touch();
  }
  /** What can be said of it now, in a word or a number. */
  private said(sky: Sky, id: string): ObservePage['kept'] {
    const e = this.m.engine!, o = e.session.obs, hw = instrumentFor(o), key = [id, this.sight, Math.round(e.unix() / 60000), o.exposureTimeSec, o.stackCount, o.apertureDiameterM, o.bandIds.join(), o.filmDevice, o.filmSeconds, o.filmTracking, sky.spot.lat.toFixed(3), sky.spot.lon.toFixed(3)].join('/');
    if (this.kept?.key === key) return this.kept;
    const { night, lamps } = sky.at(0), lamp = lamps.find(l => l.id === id); if (!lamp) return null;
    let line: string = byEye(night, lamp), good = line === 'Seen' || line === 'Faint';
    if (this.sight && lamp.altDeg > 0) {
      const g = gearOf(e), n = (v: number) => say.grouped(Math.round(v)), day = Math.abs(sky.sys.get(sky.spot.world).day ?? Infinity), trail = 360 * (o.filmSeconds ?? 0) / day;
      if (g) { const r = byCamera(sky, 0, id, g, { seconds: o.exposureTimeSec ?? hw.exposureTimeSec, count: o.stackCount ?? hw.stackCount }); if (r) { line = r[1] < 3 ? 'Too faint' : 'S/N ' + (this.sight === 2 || n(r[0]) === n(r[1]) ? n(r[1]) : n(r[0]) + ' to ' + n(r[1])); good = r[1] >= 3; } }
      else if (e.film.onFilm(e.session) && !o.filmTracking && trail > .1) { line = 'Trail ' + say.value(trail) + '°'; good = false; }
    }
    return this.kept = { key, line, good, lamp };
  }
  private planned(sky: Sky): NightPlan | null { const key = [this.id, Math.floor(this.m.engine!.unix() / 600000), sky.spot.lat.toFixed(2), sky.spot.lon.toFixed(2)].join('/'); if (this.night?.key !== key) this.night = { key, plan: plan(sky, this.id) }; return this.night.plan; }
  private shift(s: number) { const e = this.m.engine!; e.setMoment(e.session.clock.now + steps(s)); this.kept = null; this.m.touch(); }
  /** With the clock on the ground: later and earlier, back to the camera, and to the best hour. */
  duty(sky: Sky): Record<Dir, Duty> {
    const m = this.m, p = this.planned(sky), t = m.engine!.time(), by = (s: number) => (again: boolean) => this.shift(again ? 3 * s : s);
    return { left: ['', by(-600), 'detent'], right: ['Later', by(600), 'detent'], up: [t.playing ? 'Stop' : '', () => m.engine!.play(), 'ok'], down: ['Camera', () => m.turn('camera')], set: p?.best !== undefined ? ['Best', () => this.shift(p.best!), 'ok'] : ['', null] };
  }
  draw(d: Dots, f: Frame, laid: Laid) {
    const sky = this.on, m = this.m, e = m.engine!; if (!sky) return;
    if (m.mode === 'camera') tabRow(d, SIGHTS, this.sight, false, f.top - 18, 'sight', f, Math.min(200, f.right - 8), laid.zones, (by, to) => this.look(Math.min(2, Math.max(0, to ?? this.sight + by))));
    const t = this.target(sky), s = t && this.said(sky, t.id);
    if (t && s) {
      const [x, y] = toDots(d, e, t.at!), r = Math.min(d.h * .4, Math.max(14, e.size(t.id) * d.h + 6)); brackets(d, x, y, r, r * .85, Math.min(7, r * .5));
      const line = m.mode === 'time' ? Math.round(s.lamp.altDeg) + '°' : s.line, w = Math.max(measure(t.name), measure(line)), X = Math.round(x + r + 6 + w < d.w - 4 ? x + r + 6 : Math.max(4, x - r - 6 - w)), Y = Math.round(Math.min(d.h - 40, Math.max(4, y - r * .85)));
      d.text(t.name, X, Y, GREEN); d.text(line, X, Y + 11, m.mode === 'time' || s.good ? WHITE : AMBER);
    }
    if (m.mode === 'time') this.bar(d, f, laid, sky);
  }
  /** The night as a bar, dusk at the foot: how dark, whether a moon is up, how high the thing stands, and the hours that count. */
  private bar(d: Dots, f: Frame, laid: Laid, sky: Sky) {
    const p = this.planned(sky); if (!p) return;
    const w = 20, y = f.top, h = Math.min(230, f.bottom - f.top - 14), x = f.narrow ? f.right - w - 34 : f.cx - w / 2, H = p.hours, a = H[0]!.t, b = H[H.length - 1]!.t, at = (t: number) => Math.round(y + (h - 1) * (1 - (t - a) / (b - a))); if (h < 60) return;
    const ink = (r: number, g: number, c: number) => ((255 << 24) | (c << 16) | (g << 8) | r) >>> 0;
    let was: [number, number] | null = null;
    for (let j = 0; j < h; j++) {
      const q = H[Math.round((1 - j / (h - 1)) * (H.length - 1))]!, k = Math.min(1, Math.max(0, -q.sunAlt / 18)) * (sky.air > .001 ? 1 : 0) + (sky.air > .001 ? 0 : 1), moon = q.moonAlt > 0 ? 34 : 0;
      d.rect(x, y + j, w, 1, k < .35 ? ink(Math.round(214 - 330 * k), Math.round(128 - 150 * k), Math.round(60 + 60 * k)) : ink(Math.round(16 + 60 * (1 - k)) + moon, Math.round(20 + 80 * (1 - k)) + moon, Math.round(30 + 110 * (1 - k)) + moon));
      const X = x + 2 + Math.round((w - 5) * Math.max(0, q.alt) / 90); if (q.alt > 0) { d.line(was?.[0] ?? X, was?.[1] ?? y + j, X, y + j, WHITE); was = [X, y + j]; } else was = null;
    }
    d.frame(x - 1, y - 1, w + 2, h + 2, WHITE); if (a <= 0 && b >= 0) { d.rect(x - 5, at(0), w + 10, 1, WHITE); d.rect(x + w + 4, at(0) - 1, 1, 3, WHITE); }
    const taken: number[] = [], name = (text: string, t: number | undefined, c = WHITE) => { if (t === undefined || t < a || t > b) return; const Y = Math.min(y + h - 8, Math.max(y, at(t) - 3)); if (taken.some(v => Math.abs(v - Y) < 11)) return; taken.push(Y); d.textEnd(text, x - 9, Y, c); };
    const clock = (t: number) => say.date(this.m.engine!.unix() + t * 1000).split(' ').at(-1)!;
    name(p.best === undefined ? '' : 'Best ' + clock(p.best), p.best, GREEN); name('Dark', p.dark); name('Dawn', p.dawn); name('Moonset', p.moonset); name('Moonrise', p.moonrise);
    laid.zones.push({ id: 'night', label: 'The night', x: x - 4, y, w: w + 8, h, act: () => {}, slide: (_x, v) => this.shift(a + (b - a) * (1 - v)) });
  }
}
