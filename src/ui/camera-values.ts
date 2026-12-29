/**
 * What a photographer turns, one form for every camera: focal length, aperture, time, sensitivity, exposure, white, stack. Each says where it
 * stands, which stops it has, what sets it, and what the preset had. All values are written through the controls of schema.ts, so a camera
 * comes to the same settings by whichever way they are made.
 */
import { compile, currentGraph, graph } from '../engine/camera/graph/observe';
import { onTurningGround, type CameraState } from '../core/camera';
import { instrumentFor } from '../engine/camera/camera-state';
import { optics, setFocalLength } from '../engine/camera/optical-zoom';
import { exposureLimits } from '../engine/camera/observe/exposure';
import { filmDevice, type FilmId } from '../engine/film/device';
import type { ObsState } from '../makers/galaxy/types';
import type { RendererSession } from '../session/renderer-session';
import type { Program } from './film-parts';
import type { Engine } from './engine';
import type { Icon } from './dots';
import { OF_CAMERA, wear, type OwnCameras } from './own-cameras';
import * as say from './say';
import { along, field, grain, iris, smooth, steps, temperature, trail, wedge, type Stop, type Strip } from './strip';

export type ValueId = 'focal' | 'aperture' | 'time' | 'iso' | 'exposure' | 'white' | 'stack' | 'zoom';
/** What the meter of the camera came to. */
export interface Metered { f: number; seconds: number; iso?: number; count?: number }
export interface Turn extends Strip {
  id: ValueId; icon: Icon;
  /** Along the band, 0 to 1. */ set: (share: number, again?: boolean) => void;
  /** To the next stop that way; past the first one the camera sets it itself, where it can. */ step: (d: number, again?: boolean) => void;
  /** The camera sets it itself, or no longer. */ self?: () => void;
  /** As the preset has it. */ home?: () => void;
  type?: (text: string) => boolean; typed?: string;
}

const APERTURES = [1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 32], LENGTHS = [8, 14, 20, 28, 35, 50, 85, 135, 200, 300, 600, 1000, 2000], SPEEDS = [100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 51200, 102400];
const MIN = 60, H = 3600, TIMES = [1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 15, 30, MIN, 2 * MIN, 4 * MIN, 8 * MIN, 15 * MIN, 30 * MIN, H, 2 * H, 4 * H, 8 * H, 16 * H, 32 * H, 64 * H];
const WHITES = [2000, 3200, 4400, 5500, 6500, 8000, 10000, 12000], EVS = [-3, -2, -1, 0, 1, 2, 3];
/** 1, 2, 5, 10 and so on between two ends. */
function decades(lo: number, hi: number): number[] { const out: number[] = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const k of [1, 2, 5]) { const v = Number((k * 10 ** e).toPrecision(3)); if (v >= lo * .999 && v <= hi * 1.001) out.push(v); } return out; }
const three = (v: number) => Number(v.toPrecision(3));
export const seconds = (s: number) => s < .3 ? '1/' + Math.round(1 / s) : s < 100 ? (s < 1 && Math.abs(1 / s - Math.round(1 / s)) < .02 ? '1/' + Math.round(1 / s) : three(s) + ' s') : s < 5400 ? three(s / 60) + ' min' : three(s / 3600) + ' h';
export const millimetres = (mm: number) => mm < 1 ? three(mm * 1000) + ' µm' : mm < 10000 ? Number(mm.toPrecision(mm < 100 ? 3 : 4)) + ' mm' : say.length(mm / 1000);
export const metres = (m: number) => m < 1 ? millimetres(m * 1000) : three(m) + ' m';
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
const number = (t: string) => { const n = Number(t.replace(',', '.').replace(/[^\d.eE+−-]/g, '').replace('−', '-')); return t.trim() && Number.isFinite(n) ? n : NaN; };
/** `1/125`, `4 s`, `2 min`, `1 h`. */
const time = (t: string) => { const f = t.match(/^\s*1\s*\/\s*([\d.,]+)/); if (f) return 1 / Number(f[1]!.replace(',', '.')); const n = number(t.replace(/[a-z\s]+$/i, '')); return n * (/h/i.test(t) ? H : /min|m\s*$/i.test(t) ? MIN : 1); };

type Seen = { obs: ObsState; camera: CameraState };
/** The present camera as its preset has it, without touching the one in use. */
export function asPreset(s: RendererSession): Seen {
  const p = Object.create(s) as RendererSession, own = (k: string, value: unknown) => Object.defineProperty(p, k, { value, writable: true, configurable: true });
  own('obs', structuredClone(s.obs)); own('camera', structuredClone(s.camera)); own('params', structuredClone(s.params)); own('customBands', [...s.customBands]); own('dirty', false); own('markDirty', () => {});
  const g = currentGraph(s.obs); compile(graph(g.device)).install(p);
  return { obs: p.obs, camera: p.camera };
}
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class CameraValues {
  metered: Metered | null = null;
  private base: { key: string; seen: Seen } | null = null;
  constructor(private readonly e: Engine, private readonly mine: OwnCameras) {}
  readonly sayTime = seconds;
  private get film() { return this.e.film.onFilm(this.e.session); }
  /** How the preset has it. */
  preset(): Seen {
    const s = this.e.session, d = currentGraph(s.obs).device, own = this.mine.of(s.obs.ownCamera), key = JSON.stringify([d, s.camera.width, s.camera.height, s.activeScenario.id, own?.id]);
    if (this.base?.key !== key) { const seen = asPreset(s); if (own) wear(seen, own); this.base = { key, seen }; }
    return this.base.seen;
  }
  /** Names of the settings that stand elsewhere than in the preset. */
  changed(): string[] {
    const s = this.e.session, p = this.preset(), read = (x: Seen, k: string) => (Reflect.get(VALUES_OF, k) as ((x: Seen) => unknown) | undefined)?.(x) ?? Reflect.get(x.obs, k);
    const now: Seen = { obs: s.obs, camera: s.camera }, own = s.activeScenario.obsPatch ?? {}, off = OF_CAMERA.filter(k => k !== 'focalLengthM' && !same(read(now, k), read(p, k)) && !(k in own && same(s.obs[k], Reflect.get(own, k)))) as string[];
    if (optics(s.camera, s.obs).film && !same(s.camera.filmFocalMm, p.camera.filmFocalMm)) off.push('focalLength_mm');
    return off;
  }

  // ---------------------------------------------------------------- who sets what

  /** Which of aperture and time the visitor has set. */
  private own(): { aperture: boolean; time: boolean } { const p = this.e.film.programs(this.e.session).now; return { aperture: p === 'Av' || p === 'M', time: p === 'Tv' || p === 'M' }; }
  /** The program in which just these are the visitor's own. What the meter had found stays where it was, so that nothing jumps. */
  private take(want: { aperture: boolean; time: boolean }) {
    const e = this.e, s = e.session, { now, all } = e.film.programs(s), was = this.own(), wished: Program = want.aperture ? want.time ? 'M' : 'Av' : want.time ? 'Tv' : now === 'Auto' || now === 'P' ? now : s.obs.iso !== undefined && !this.film ? 'P' : 'Auto';
    const to = all.includes(wished) ? wished : want.time || want.aperture ? 'M' : 'Auto'; if (to === now) return;
    const m = this.metered; e.film.useProgram(s, to); if (!m) return;
    // What becomes the visitor's own begins where the meter had it.
    if (!was.aperture && (to === 'M' || to === 'Av')) this.write(this.film ? 'filmAperture' : 'apertureDiameterM', this.film ? m.f : this.focal() / 1000 / m.f);
    if (!was.time && (to === 'M' || to === 'Tv')) this.write(this.film ? 'filmSeconds' : 'exposureTimeSec', m.seconds);
  }
  private focal() { return optics(this.e.session.camera, this.e.session.obs).focal; }
  private write(id: string, v: number | string) { this.e.control(id)?.write?.(v); }
  private edit(again: boolean | undefined, go: () => void) { if (again) go(); else this.e.history.edit(go); this.e.changed(); }

  // ---------------------------------------------------------------- one value

  private turn(x: { id: ValueId; icon: Icon; name: string; now: number; stops: number[]; lo?: number; hi?: number; linear?: boolean; say: (v: number) => string; short?: (v: number) => string; paint: Strip['paint'] | ((at: (v: number) => number, stops: Stop[]) => Strip['paint']); painted?: boolean;
    limits?: [number, number]; /** The band ends with the limits: nothing to hatch. */ whole?: boolean; auto?: boolean; was?: number; fact?: string; put: (v: number) => void; self?: () => void; home?: () => void; read?: (t: string) => number; free?: boolean; text?: string }): Turn {
    const lo = x.lo ?? x.stops[0]!, hi = x.hi ?? x.stops.at(-1)!, at = (v: number) => hi === lo ? .5 : Math.min(1, Math.max(0, x.linear ? (v - lo) / (hi - lo) : along(Math.max(v, 1e-30), lo, hi))), back = (s: number) => x.linear ? lo + s * (hi - lo) : lo * (hi / lo) ** s;
    const [least, most] = x.limits ?? [lo, hi], hold = (v: number) => Math.min(most, Math.max(least, v)), stops = x.stops.map(v => ({ at: at(v), name: (x.short ?? x.say)(v) })), put = (v: number, again?: boolean) => this.edit(again, () => x.put(v));
    return {
      id: x.id, icon: x.icon, name: x.name, text: x.text ?? x.say(x.now), share: at(x.now), stops, paint: x.painted ? (x.paint as (at: (v: number) => number, stops: Stop[]) => Strip['paint'])(at, stops) : x.paint as Strip['paint'], auto: x.auto, fact: x.fact,
      least: x.whole ? undefined : at(least), most: x.whole ? undefined : at(most), was: x.was === undefined || Math.abs(at(x.was) - at(x.now)) < .002 ? undefined : at(x.was),
      set: (s, again) => put(hold(back(Math.min(1, Math.max(0, s)))), again),
      step: (d, again) => {
        const all = x.stops.filter(v => v >= least * (least > 0 ? .999 : 1.001) && v <= most * (most > 0 ? 1.001 : .999)), eps = x.linear ? (hi - lo) * 1e-4 : 0, past = d > 0 ? all.filter(v => x.linear ? v > x.now + eps : v > x.now * 1.012) : all.filter(v => x.linear ? v < x.now - eps : v < x.now / 1.012).reverse();
        // Automatic stands before the first stop: only the way up leads out of it.
        if (x.auto) return x.self && d > 0 ? this.edit(again, x.self) : undefined;
        const to = past[0] ?? (d > 0 ? x.now < most * .999 ? most : undefined : x.now > least * 1.001 ? least : undefined);
        if (to !== undefined) put(to, again); else if (d < 0 && x.self && x.auto === false) this.edit(again, x.self);
      },
      self: x.self && (() => this.edit(false, x.self!)), home: x.home ?? (x.was === undefined ? undefined : () => put(x.was!)),
      typed: String(Number(x.now.toPrecision(4))), type: t => { const n = (x.read ?? number)(t); if (!Number.isFinite(n) || !x.linear && n <= 0) return false; put(x.free ? n : hold(n)); return true; },
    };
  }

  private focalTurn(): Turn | null {
    const e = this.e, s = e.session, l = optics(s.camera, s.obs), p = this.preset(), wideMm = l.film ? Math.max(...filmDevice(s.obs.filmDevice as FilmId).body.formatMm!) : 2 * l.focal * Math.tan((s.camera.fovYDeg ?? 40) * Math.PI / 360) * Math.max(1, s.camera.width / s.camera.height), angle = (f: number) => { const a = 2 * Math.atan(wideMm / 2 / f) * 180 / Math.PI; return Number(a.toPrecision(a < 10 ? 2 : 3)) >= 20 ? Math.round(a) : Number(a.toPrecision(2)); };
    const base = { id: 'focal' as const, icon: 'small-lens' as const, name: 'Focal length', now: l.focal, say: millimetres, short: (v: number) => v < 10000 ? String(three(v)) : metres(v / 1000), was: optics(p.camera, p.obs).focal };
    if (l.adjustable) {
      const wide = l.focal > 3000 || l.max > 1e6 && l.native > 3000, lo = l.max > 1e6 ? wide ? Math.min(1, l.focal) : Math.min(8, l.focal) : l.min, hi = l.max > 1e6 ? wide ? Math.max(1e6, l.focal) : Math.max(2000, l.focal) : l.max;
      const free = !!s.obs.unlockOptics || l.custom, [a, b] = s.obs.unlockOptics && !l.custom ? [8, Math.max(2000, l.focal)] : [lo, hi];
      const half = l.film ? filmDevice(s.obs.filmDevice as FilmId).body.formatMm![1]! / 2 : wide ? 200 : 12, seen = field(a, b, half);
      return this.turn({ ...base, stops: wide ? decades(a, b) : [...new Set([...LENGTHS.filter(v => v > a * 1.02 && v < b * .98), a, b])].sort((x, y) => x - y), lo: a, hi: b, fact: angle(l.focal) + '°', paint: seen, free, put: v => this.write('focalLength_mm', v) });
    }
    if (!l.film) return null;
    // A lens of fixed length: the others that fit this camera and this film.
    const all = e.film.lensesFor(s), lo = (all[0]?.f ?? l.focal) * .6, hi = (all.at(-1)?.f ?? l.focal) * 1.6;
    const fits = (v: number) => all.reduce((x, y) => Math.abs(Math.log(y.f / v)) < Math.abs(Math.log(x.f / v)) ? y : x);
    return this.turn({ ...base, stops: [...new Set(all.map(x => x.f))], lo, hi, limits: [all[0]?.f ?? l.focal, all.at(-1)?.f ?? l.focal], whole: true, fact: angle(l.focal) + '°', paint: field(lo, hi, filmDevice(s.obs.filmDevice as FilmId).body.formatMm![1]! / 2), was: undefined, put: v => { if (!all.length) return; const to = fits(v); if (to.f === l.focal) return; if (!to.inUse) e.film.useFilm(s, to.film);
      // The lens one turns to is the lens: the length a scene asked for (the lens needed) gives way to it.
      setFocalLength(s.camera, s.obs, to.f); } });
  }
  private apertureTurn(): Turn | null {
    const e = this.e, s = e.session, o = s.obs, p = this.preset().obs, all = e.film.programs(s).all, mine = this.own(), m = this.metered;
    const flip = () => this.take({ ...mine, aperture: !mine.aperture });
    if (this.film) {
      const [lo, hi] = filmDevice(o.filmDevice as FilmId).lens.fRange! as [number, number], fixed = lo === hi && !o.unlockOptics, now = !mine.aperture && m && !fixed ? m.f : fixed ? lo : o.filmAperture ?? lo, a = lo * .86, b = hi * 1.16, stops = [...new Set([...APERTURES.filter(v => v > a && v < b && Math.abs(Math.log(v / lo)) > .12), ...lo > a ? [lo] : []])].sort((x, y) => x - y);
      return this.turn({ id: 'aperture', icon: 'small-iris', name: 'Aperture', now, text: !fixed && !mine.aperture && !m ? 'Auto' : undefined, say: v => 'F' + Number(v.toPrecision(2)), short: v => String(Number(v.toPrecision(2))), stops, lo: a, hi: b, limits: o.unlockOptics ? [a, b] : [lo, hi], whole: true, painted: true, paint: (_at: unknown, x: Stop[]) => iris(x), free: !!o.unlockOptics,
        auto: fixed || !all.includes('Av') ? undefined : !mine.aperture, was: p.filmAutomatic ? undefined : p.filmAperture, fact: metres(this.focal() / 1000 / now), put: v => { if (fixed) return; if (!mine.aperture) this.take({ ...mine, aperture: true }); this.write('filmAperture', v); }, self: fixed || !all.includes('Av') ? undefined : flip, home: () => this.edit(false, () => this.take({ ...this.own(), aperture: false })) });
    }
    const hw = instrumentFor(o), limits = exposureLimits(hw), c = e.control('apertureDiameterM')!;
    if (!limits.programmable && !limits.eye && !o.unlockOptics) return null;
    const [lo, hi] = c.deviceRange!(), D = Number(c.read!()), focal = this.focal() / 1000, photo = !!hw.lens && !o.unlockOptics, can = all.includes('Av'), now = !mine.aperture && m && can ? focal / m.f : D;
    if (photo) { const f = (d: number) => focal / d, a = f(hi) * .86, b = f(lo) * 1.16; return this.turn({ id: 'aperture', icon: 'small-iris', name: 'Aperture', now: f(now), say: v => 'F' + Number(v.toPrecision(2)), short: v => String(Number(v.toPrecision(2))), stops: APERTURES.filter(v => v > a && v < b), lo: a, hi: b, limits: [f(hi), f(lo)], whole: true, painted: true, paint: (_at: unknown, x: Stop[]) => iris(x), auto: can ? !mine.aperture : undefined, fact: metres(now),
      put: v => { if (!mine.aperture) this.take({ ...mine, aperture: true }); this.write('apertureDiameterM', focal / v); }, self: can ? flip : undefined, home: () => this.edit(false, () => this.take({ ...this.own(), aperture: false })) }); }
    const a = limits.eye ? lo : Math.min(.01, D), b = limits.eye ? hi : Math.max(100, D), stops = limits.eye ? [.002, .003, .004, .005, .006, .007] : decades(a, b);
    return this.turn({ id: 'aperture', icon: 'small-iris', name: limits.eye ? 'Pupil' : 'Aperture', now, say: metres, short: v => v < 1 ? millimetres(v * 1000) : metres(v), stops, lo: a, hi: b, painted: true, paint: (_at: unknown, x: Stop[]) => iris([...x].reverse().map((t, i) => ({ at: x[i]!.at, t }))), free: !!o.unlockOptics, auto: can ? !mine.aperture : undefined,
      put: v => { if (can && !mine.aperture) this.take({ ...mine, aperture: true }); this.write('apertureDiameterM', v); }, self: can ? flip : undefined, home: () => this.edit(false, () => { this.take({ ...this.own(), aperture: false }); o.apertureDiameterM = p.apertureDiameterM; }) });
  }
  private timeTurn(): Turn | null {
    const e = this.e, s = e.session, o = s.obs, all = e.film.programs(s).all, mine = this.own(), m = this.metered, hw = instrumentFor(o), id = this.film ? 'filmSeconds' : 'exposureTimeSec', c = e.control(id)!, [lo, hi] = c.deviceRange!(), read = Number(c.read!());
    const replay = e.film.programs(s).now === 'replay', auto = !mine.time && !replay, can = all.includes('Tv') || all.includes('M'), now = auto && m ? m.seconds : read, stops = TIMES.filter(v => v >= lo * .98 && v <= hi * 1.02), a = Math.min(lo, now), b = Math.max(hi, now);
    const day = this.film && !o.filmTracking && onTurningGround(s.camera) ? 86164 : 0, drift = day ? 360 * now / day : 0;
    return this.turn({ id: 'time', icon: 'small-clock', name: 'Time', now, text: auto && !m ? 'Auto' : seconds(now), say: seconds, stops: stops.length ? stops : [read], lo: a, hi: b > a ? b : a * 2, limits: [lo, hi], paint: trail, auto: can ? auto : undefined, read: time, fact: drift > .02 ? `stars move ${three(drift)}°` : !this.film && (o.stackCount ?? hw.stackCount) > 1 && !auto ? 'all ' + seconds(now * (o.stackCount ?? hw.stackCount)) : undefined,
      put: v => { if (!mine.time) this.take({ ...mine, time: true }); this.write(id, v); }, self: can ? () => this.take({ ...mine, time: !mine.time }) : undefined, home: () => this.edit(false, () => this.take({ ...this.own(), time: false })) });
  }
  private isoTurn(): Turn | null {
    const e = this.e, s = e.session, o = s.obs, hw = instrumentFor(o); if (this.film || !exposureLimits(hw).programmable) return null;
    const c = e.control('iso')!, [lo, hi] = c.deviceRange!(), by = o.exposureProgram === 'Auto', now = by && this.metered?.iso ? this.metered.iso : Number(c.read!()), was = this.preset().obs.iso;
    return this.turn({ id: 'iso', icon: 'small-film', name: 'ISO', now, say: v => String(Math.round(v)), stops: SPEEDS.filter(v => v >= lo && v <= hi), lo: Math.min(lo, now), hi: Math.max(hi, now), limits: [lo, hi], paint: grain, auto: by, was,
      put: v => { if (o.exposureProgram === 'Auto') e.film.useProgram(s, 'P'); this.write('iso', Math.round(v)); }, self: () => { if (o.exposureProgram === 'Auto') { e.film.useProgram(s, 'P'); this.write('iso', Math.round(now)); } else if (o.exposureProgram === 'P') e.film.useProgram(s, 'Auto'); else o.iso = undefined; } });
  }
  /** Brighter or darker than the meter says; without a meter, the brightness of the picture. */
  private exposureTurn(): Turn | null {
    const e = this.e, o = e.session.obs, c = e.control('filmIndex')!;
    if (this.film && (o.filmAutomatic ?? true)) { const iso = filmDevice(o.filmDevice as FilmId).stock.params.iso; return this.turn({ id: 'exposure', icon: 'small-exposure', name: 'Exposure', now: Math.log2(iso / Number(c.read!())), say: signed, short: v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0', stops: EVS, linear: true, paint: steps(19), was: 0, put: v => { if (Math.abs(v) < 1e-6) o.filmIndex = undefined; else this.write('filmIndex', Math.min(12800, Math.max(6, iso / 2 ** v))); } }); }
    const g = e.control('displayGainMult')!; if (!(g.visibleWhen?.() ?? true)) return null;
    const [lo, hi] = g.range!; return this.turn({ id: 'exposure', icon: 'small-exposure', name: 'Exposure', now: Math.log2(Number(g.read!())), say: signed, short: v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0', stops: EVS, linear: true, limits: [Math.log2(lo), Math.log2(hi)], paint: steps(19), was: Math.log2(this.preset().obs.displayGainMult ?? 1), put: v => this.write('displayGainMult', Number((2 ** v).toPrecision(3))) });
  }
  private whiteTurn(): Turn | null {
    const e = this.e, o = e.session.obs, b = e.control('whiteBalance')!; if (!(b.visibleWhen?.() ?? true)) return null;
    const auto = (o.whiteBalance ?? 'auto') === 'auto', fixed = { sunlight: 5772, starlight: 4400 }[o.whiteBalance as 'sunlight'], now = fixed ?? Number(e.control('whiteKelvin')!.read!());
    return this.turn({ id: 'white', icon: 'small-sun', name: 'White', now, text: auto ? 'Auto' : undefined, say: v => Math.round(v) + ' K', short: String, stops: WHITES, linear: true, paint: temperature(2000, 12000), auto, put: v => { this.write('whiteBalance', 'kelvin'); this.write('whiteKelvin', Math.round(v / 50) * 50); },
      self: () => { if (auto) { this.write('whiteBalance', 'kelvin'); this.write('whiteKelvin', Math.round(now / 50) * 50); } else this.write('whiteBalance', 'auto'); }, home: () => this.edit(false, () => { const p = this.preset().obs; o.whiteBalance = p.whiteBalance; o.whiteKelvin = p.whiteKelvin; }) });
  }
  private stackTurn(): Turn | null {
    const c = this.e.control('stackCount')!; if (!(c.visibleWhen?.() ?? true)) return null;
    const now = Number(c.read!()), o = this.e.session.obs, t = Number(this.e.control(this.film ? 'filmSeconds' : 'exposureTimeSec')!.read!());
    return this.turn({ id: 'stack', icon: 'small-stack', name: 'Stack', now, say: v => 'x' + Math.round(v), short: v => String(Math.round(v)), stops: [1, 4, 16, 64, 256, 1024, 4096], paint: smooth, fact: now > 1 ? 'all ' + seconds(t * now) : undefined, was: this.preset().obs.stackCount, put: v => { o.stackCount = undefined; this.write('stackCount', Math.round(v)); } });
  }
  private zoomTurn(): Turn | null {
    const c = this.e.control('digitalZoom')!; if (this.film || optics(this.e.session.camera, this.e.session.obs).adjustable) return null;
    return this.turn({ id: 'zoom', icon: 'small-lens', name: 'Zoom', now: Number(c.read!()), say: v => three(v) + '×', short: v => String(three(v)), stops: [1, 4, 16, 64, 256, 1024, 4096], paint: field(12, 12 * 4096), was: 1, put: v => this.write('digitalZoom', v) });
  }
  /** Null for a name that is no dial: other pages type into fields of their own. */
  get(id: ValueId): Turn | null { return ({ focal: () => this.focalTurn(), aperture: () => this.apertureTurn(), time: () => this.timeTurn(), iso: () => this.isoTurn(), exposure: () => this.exposureTurn(), white: () => this.whiteTurn(), stack: () => this.stackTurn(), zoom: () => this.zoomTurn() } as Partial<Record<string, () => Turn | null>>)[id]?.() ?? null; }
}
/** Some settings are left out when they are as usual: then both sides read the usual. */
const VALUES_OF: Partial<Record<string, (x: Seen) => unknown>> = {
  tonemapMode: x => x.obs.tonemapMode ?? 'device', whiteBalance: x => x.obs.whiteBalance ?? 'auto', displayGainMult: x => x.obs.displayGainMult ?? 1, filmCrop: x => x.obs.filmCrop ?? 1, halphaNarrowbandWeight: x => x.obs.halphaNarrowbandWeight ?? 0, meteringMode: x => x.obs.meteringMode ?? 'matrix', filmPresentation: x => x.obs.filmPresentation ?? 'image', viewSurveyMode: x => x.obs.viewSurveyMode ?? 'mode_a', autoExposure: x => !!x.obs.autoExposure,
};
/** A line of a list as a slider: what has no meaning of its own to show just rises. */
export const plainStrip = (name: string, text: string, share: number, was?: number): Strip => ({ name, text, share, stops: [0, .25, .5, .75, 1].map(at => ({ at, name: '' })), paint: wedge, was });
