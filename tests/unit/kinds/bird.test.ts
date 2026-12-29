import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEATHERS, STACKS, glossOfStack, mixOf, sentByFeather, type Dose } from '../../../src/engine/matter/feather';
import { BIRDS } from '../../../src/fauna/bird-kinds';
import { BIRD_HEAD, FEATHER, HOWS, bird as grown, coat } from '../../../src/fauna/birds';
import { BIRD_BUILDER, birdForm } from '../../../src/fauna/bird-core';
import { bird, someBird } from '../../../src/kinds/bird/index';
import { onSite } from '../../../src/engine/scene';

const place = onSite(0, [0, 0, 0], 0).place, dose = (d: Partial<Dose>): Dose => ({ dark: 0, rust: 0, yellow: 0, red: 0, blue: 0, peak: 470, film: 0, ...d }), kindOf = (id: string) => BIRDS.findIndex(b => b.id === id);
describe('birds', () => {
  it('are grown by the builder that their kept forms are named after, which tells nobody\'s home and knows no deer', () => {
    const own = (n: string) => readFileSync(new URL(`../../../src/${n}`, import.meta.url)), hash = (...b: Uint8Array[]) => { const h = createHash('sha256'); for (const x of b) h.update(x); return h.digest('hex').slice(0, 8); }, wasm = own('fauna/birds.wasm');
    expect(BIRD_BUILDER, 'What grows a bird has changed: write this into BIRD_BUILDER (src/fauna/bird-core.ts)').toBe(`${hash(wasm)}-${hash(own('fauna/birds.ts'), own('engine/matter/feather.ts'))}`);
    expect(wasm.toString('latin1')).not.toMatch(/\/(Users|home)\/|[A-Z]:\\Users/); expect(WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(e => e.name)).not.toContain('clip');
    expect(WebAssembly.Module.exports(new WebAssembly.Module(own('fauna/fauna.wasm'))).map(e => e.name)).not.toContain('bird');
  });
  it('have the colours of their pigments, mixed from six coats', () => {
    // A drake's breast, his grey flank, a robin's breast, an orange foot, a black cap.
    for (const [name, d] of Object.entries({ breast: dose({ dark: 3.2, rust: 6 }), flank: dose({ dark: 0.13, rust: 0.015 }), robin: dose({ dark: 1, rust: 3.2 }), foot: dose({ dark: 0.1, rust: 0.2, yellow: 5, red: 0.75 }), cap: dose({ dark: 14, rust: 2 }) })) {
      const { of, share, off } = mixOf(d); expect(share[0] + share[1] + share[2]).toBeCloseTo(1, 9); expect(new Set(of).size).toBe(3); expect(off, name).toBeLessThan(0.05);
    }
    expect(sentByFeather(FEATHERS.white, 550)).toBeGreaterThan(0.75); expect(sentByFeather(FEATHERS.dark, 550)).toBeLessThan(0.03);
  });
  it('shine where their layers lie: the strongest at the first order, next to nothing far past it', () => {
    for (const nm of STACKS) { expect(glossOfStack(nm, nm)).toBeCloseTo(0.42, 9); expect(glossOfStack(nm, nm * 1.25)).toBeLessThan(0.2); expect(glossOfStack(nm, nm * 2.5)).toBeLessThan(1e-3); }
    const w = coat(dose({ dark: 16, film: 268 })); expect(w >>> 28).toBe(1); expect(w & 4095).toBe(268); expect(coat(dose({ dark: 1 })) >>> 28).toBe(0);
  });
  it('are as large and as quick as their table says', () => {
    expect(BIRDS.length).toBeGreaterThan(70); expect(new Set(BIRDS.map(b => b.id)).size).toBe(BIRDS.length);
    for (const id of ['mallard', 'robin', 'mute swan']) for (const how of [0, 2]) {
      const b = BIRDS[kindOf(id)]!, f = birdForm({ kind: kindOf(id), seed: 12, hen: false, how }, 4, 0.05);
      expect(f.halfM, id).toBeLessThan(b.reachM[how]!); if (how === 2) expect(f.halfM, id).toBeGreaterThan(0.3 * b.spanM);
    }
    const hz = (id: string) => BIRDS[kindOf(id)]!.hz[2]!; expect(hz('robin')).toBeGreaterThan(hz('mallard')); expect(hz('mallard')).toBeGreaterThan(hz('mute swan'));
  });
  it('keep one net through every loop, whatever the kind', () => {
    for (let k = 0; k < BIRDS.length; k += 4) for (let how = 0; how < HOWS.length; how++) { const f = birdForm({ kind: k, seed: 3, hen: k % 8 === 0, how }, 4, 0.05), n = f.corners.length / 2; expect(f.moving.length, `${BIRDS[k]!.id} ${HOWS[how]}`).toBe(4 * (2 * n - f.still.length)); }
  }, 60000);
  it('come as words that point at their own feathers', () => {
    const m = grown(someBird(1, place, 'mallard', 'flies').data.form, 0.05), w = m.words, corners = (w[4]! - w[3]!) / 2, feathers = (w[3]! - BIRD_HEAD) / FEATHER;
    expect(w[1]! + w[2]!).toBe(corners); expect(w[2]!).toBeGreaterThan(100); for (let i = 0; i < corners; i++) expect(w[w[3]! + 2 * i + 1]!).toBeLessThan(feathers); expect(feathers).toBeLessThan(65536);
    for (const i of m.index) if (i >= corners) throw new Error('A corner that is not there');
  });
  it('beat as often as they do, and are never put into the world by themselves', () => {
    const { data } = someBird(1, place, 'mallard', 'flies', false, 0); expect((bird.time as (d: unknown, t: bigint) => { now: number })(data, 0n).now).toBe(0); expect(bird.place).toBeUndefined();
  });
});
