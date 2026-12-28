import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { randF32 } from '../../../../../src/core/random/rng';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import type { Cell } from '../../../../../src/engine/run/things/kind';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { cellLevel, Placer, placing, settingsOf, type NearGround } from '../../../../../src/engine/run/things/place';
import { onSite } from '../../../../../src/engine/run/things/scene';
import { BUILDER, clip } from '../../../../../src/makers/life/fauna/core';
import { sentByHair } from '../../../../../src/core/physics/matter/substances/hair';
import { coatWord } from '../../../../../src/makers/life/fauna/fur';
import { roundFor, wayOf } from '../../../../../src/makers/life/fauna/round';
import { onLand } from '../../../../../src/makers/built/ways/way';
import { steps } from '../../../../../src/universe/time/clock';
import { living, redDeer, someDeer } from '../../../../../src/kinds/life/red-deer/world';

const place = onSite(0, [0, 0, 0], 0).place, wasm = readFileSync(new URL('../../../../../src/makers/life/fauna/core.wasm', import.meta.url));
describe('a red deer', () => {
  it('is grown by the builder that its kept forms are named after, which tells nobody\'s home', () => {
    const own = (n: string) => readFileSync(new URL(`../../../../../src/makers/life/fauna/${n}`, import.meta.url), 'utf8').replace(/^(?:import |\s*\/[/*]| \*).*\n/gm, ''), hash = (...b: (Uint8Array | string)[]) => { const h = createHash('sha256'); for (const x of b) h.update(x); return h.digest('hex').slice(0, 8); };
    expect(BUILDER, 'What grows a form has changed: write this into BUILDER (src/makers/life/fauna/core.ts)').toBe(`${hash(wasm)}-${hash(own('mesh.ts'), own('fur.ts'), own('round.ts'), own('../../../core/physics/matter/substances/hair.ts'))}`);
    expect(wasm.toString('latin1')).not.toMatch(/\/(Users|home)\/|[A-Z]:\\Users/);
  });
  it('goes its round as the builder made it: its way over the ground and its clip together', () => {
    for (const id of ['hind', 'stag', 'calf'] as const) {
      const a = living(id, false, 9.81), old = clip(a.who, a.gravity, a.day, 12), { path, clip: now } = roundFor(a), w = wayOf(path, 1, 0), x = new Float32Array(old.words.buffer), y = new Float32Array(now.words.buffer);
      const half = (v: number) => (v << 16 >> 16) / 32767, turn = (words: Uint32Array, o: number) => [half(words[o]!), half(words[o]! >>> 16), half(words[o + 1]!), half(words[o + 1]! >>> 16)] as const, on = ([i, j, k, r]: readonly number[], v: readonly number[]) => { const c = [2 * (j! * v[2]! - k! * v[1]!), 2 * (k! * v[0]! - i! * v[2]!), 2 * (i! * v[1]! - j! * v[0]!)]; return [v[0]! + r! * c[0]! + j! * c[2]! - k! * c[1]!, v[1]! + r! * c[1]! + k! * c[0]! - i! * c[2]!, v[2]! + r! * c[2]! + i! * c[1]! - j! * c[0]!]; };
      let far = 0; for (let i = 0; i < old.frames; i += 7) { const { at, heading } = onLand(w, steps(i * 52 / old.frames)), co = Math.cos(heading), si = Math.sin(heading);
        for (let b = 0; b < old.bones; b += 3) for (const p of [[0, 0, 0], [.6, .1, 1.2]]) { const o = (i * old.bones + b) * 5, u = on(turn(old.words, o), p).map((v, k) => v + x[o + 2 + k]!), q = on(turn(now.words, o), p).map((v, k) => v + y[o + 2 + k]!), z = [at[0] + co * q[0]! - si * q[1]!, at[1] + si * q[0]! + co * q[1]!, at[2] + q[2]!]; far = Math.max(far, Math.hypot(...u.map((v, k) => v - z[k]!))); } }
      expect(far, id).toBeLessThan(1e-3);
      for (let i = 0; i < now.frames; i++) expect(Math.hypot(y[i * now.bones * 5 + 2]!, y[i * now.bones * 5 + 3]!), id).toBeLessThan(.12);
    }
  });
  it('is somewhere else a moment later, and back where it was after a round', () => {
    const c = clip(someDeer(1, place, 'hind', 0).data.form.who, 9.81, 7, 12), f = new Float32Array(c.words.buffer), root = (i: number) => [0, 1, 2].map(k => f[(i % c.frames) * c.bones * 5 + 2 + k]!), gone = (a: number, b: number) => Math.hypot(...root(a).map((x, i) => x - root(b)[i]!));
    expect(c.frames).toBe(624); expect(gone(0, c.frames - 1)).toBeLessThan(0.02); expect(Math.max(...Array.from({ length: c.frames }, (_, i) => gone(0, i)))).toBeGreaterThan(1.5);
    for (let i = 1; i < c.frames; i++) expect(gone(i, i - 1) * 12).toBeLessThan(2.2);
  });
  it('has the colours of its pigments', () => {
    const own = [[0.04, 0.3], [0.3, 4.5], [6, 1.5]] as const, byte = (x: number) => Math.round(Math.sqrt(x / 8) * 255);
    for (const [dark, red] of [[0.6, 2.4], [0.1, 1.2], [2.3, 1.8], [0.05, 0.6]] as const) { const w = coatWord(byte(dark) | byte(red) << 8 | 40 << 16), s = [0, 8, 16].map(b => (w >>> b & 255) / 255); expect(w >>> 24).toBe(40); expect(s[0]! + s[1]! + s[2]!).toBeCloseTo(1, 1);
      for (const um of [0.62, 0.55, 0.46]) expect(Math.abs(own.reduce((a, [d, r], i) => a + s[i]! * sentByHair(d, r, um), 0) - sentByHair(dark, red, um)), `${dark} ${red} ${um}`).toBeLessThan(0.035); }
  });
  const herd = (kelvin: number, rainMm: number, amount: number) => {
    const fields = newFields(); fields.own({ id: 't', field: 'climate', value: () => Array.from({ length: 12 }, () => ({ kelvin, rainMm, wind: [0, 0, 0] as const })) });
    const sealed = fields.seal(), level = cellLevel(6.4e6, 600);
    return Array.from({ length: 60 }, (_, i): Cell => ({ frame: 'a', level, at: [1, 5000 + i, 7000 - 3 * i], layer: 0 }))
      .flatMap(cell => [...redDeer.place!.items({ seed: 1, settings: { amount }, body: { id: 'a', radiusM: 6.4e6, gravity: 9.81 }, fields: sealed, chance: (k, q) => randF32(cell.at[1], cell.at[2], k, q), chanceIn: o => (k, q) => randF32(o.at[1], o.at[2], k, q) }, cell)]).length;
  };
  it('lives where grass grows and it is cool', () => { expect(herd(281, 2.5, 1)).toBeGreaterThan(20); expect(herd(300, 0.05, 1)).toBe(0); expect(herd(250, 1, 1)).toBe(0); });
  it('stands nowhere by itself: a world with its settings untouched places none and asks for no work', () => {
    const ground: NearGround = { frame: 'a', body: 'a', seed: 1, radiusM: 6.4e6, gravity: 9.81, eyeM: [0, 0, 6.4e6 + 2] }, asked: string[] = [];
    const jobs = new Jobs({ size: 1, stop() {}, run: (source, job) => { asked.push(`${source} ${job}`); return new Promise(() => {}); } }), p = new Placer(new ItemIndex());
    const look = (chosen: Record<string, unknown>) => p.update([redDeer], [ground], k => settingsOf(k, chosen), () => jobs, placing([redDeer]));
    look({}); expect(p.idle).toBe(true); expect(asked).toEqual([]);
    look({ amount: 1 }); expect(p.idle).toBe(false); expect(asked).toEqual(['place cell']);
    look({}); expect(p.idle).toBe(true);
  });
});
