import { describe, expect, it } from 'vitest';
import { emit, stripAt, stripsFor } from '../../../../../src/engine/sound/emit';
import { impedance } from '../../../../../src/makers/shared/sound/wave/medium';
import { bandsOf, BAND_HZ } from '../../../../../src/makers/shared/sound/wave/bands';
import { spectrumOf } from '../../../../../src/makers/shared/sound/wave/spectrum';
import { hear, soundNamed } from '../../../../../src/engine/sound/hear';
import { applyPackedScene, makeMixer, mixBlock, setMixerClock } from '../../../../../src/engine/sound/mix/mixer.hot';
import { layStrip } from '../../../../../src/engine/sound/mix/strips/cache.hot';
import { hashString32, packSoundScene, Rows } from '../../../../../src/engine/sound/mix/protocol';
import { heardNow } from '../../../../../src/engine/sound/heard-now';
import { ringsFor } from '../../../../../src/engine/sound/mix/tail';
import type { Tail } from '../../../../../src/engine/sound/room/faces';
import { moment, SECOND, steps } from '../../../../../src/universe/time/clock';
import { soundFor } from '../../../../../src/ui/sound/agent.dev';
import { sure } from '../ask';
import { AIR, heard, knockAt, levelDb, POWER_W, RATE, scene, source, tone, towards, way } from './ears-kit';

const mono = { output: 'mono' } as const, leastStep = (x: Float32Array, from: number, to: number) => { let most = 0; for (let i = from + 1; i < to; i++) most = Math.max(most, Math.abs(x[i]! - x[i - 1]!)); return most; };
const LAW_DB = 10 * Math.log10(impedance(AIR) * POWER_W / (4 * Math.PI * 4) / 4e-10);

describe('how loud', () => {
  it.each(BAND_HZ)('gives a milliwatt two metres off its pressure by the law at %s Hz', hz => {
    expect(levelDb(heard(scene([way('a', towards(0), 2)]), tone(hz), mono).leftPa)).toBeGreaterThan(LAW_DB - 0.25);
  });
  it('falls by 6.02 dB each time the way is twice as long', () => {
    const at = (m: number) => levelDb(heard(scene([way('a', towards(0), m)]), tone(500), mono).leftPa);
    expect(at(2) - at(4)).toBeCloseTo(6.02, 2);
    expect(at(8) - at(16)).toBeCloseTo(6.02, 2);
  });
  it('holds each band to what the way lets through, and no other', () => {
    const gain = bandsOf(b => (b === 5 ? 0.01 : 1) / (16 * Math.PI)), only = (hz: number) => levelDb(heard(scene([way('a', towards(0), 2, { gain })]), tone(hz), mono).leftPa) - LAW_DB;
    expect(Math.abs(only(2000) + 20)).toBeLessThan(1.5);
    expect(only(500)).toBeCloseTo(0, 0);
    expect(only(8000)).toBeCloseTo(0, 0);
  });
  it('plays a record as loud as the makers made it, at the distance they made it for', () => {
    const wind = sure(soundNamed('wind-leaves')), far = 5, own = sure(hear(wind, { seed: 1, start: 0n, count: RATE, sampleRateHz: RATE }, { outside: AIR })).pressurePa;
    const out = heard(scene([way('a', towards(0), far, { delay: 0 })], { sources: [source('a', 'wind-leaves')] }), emit, { ...mono, lengthS: 1 });
    expect(levelDb(out.leftPa, 0)).toBeCloseTo(levelDb(own, 0), 0);
    const [got, made] = [out.leftPa, own].map(x => spectrumOf(x, RATE).bandsPa2);
    BAND_HZ.forEach((hz, b) => { expect(Math.abs(10 * Math.log10(got![b]! / made![b]!)), `${hz} Hz`).toBeLessThan(1); });
  });
});

describe('without air', () => {
  it('gives zeros and nothing else', () => {
    const out = heard(scene([way('a', towards(0), 2)], { medium: null }), tone(500));
    expect([...out.left, ...out.right, ...out.leftPa, ...out.rightPa].every(x => Object.is(x, 0))).toBe(true);
  });
  it('fades to zeros when the air goes, and back, with no click', () => {
    const air = scene([way('a', towards(0), 2)]), out = heard(t => t < SECOND / 5n || t > SECOND * 2n / 5n ? air : { ...air, medium: null }, tone(375), { ...mono, lengthS: 0.6 });
    expect(out.left.subarray(0.25 * RATE, 0.38 * RATE).every(x => Object.is(x, 0))).toBe(true);
    expect(levelDb(out.leftPa, 0.5)).toBeCloseTo(LAW_DB, 0);
    expect(leastStep(out.left, 1000, out.left.length)).toBeLessThan(1.1 * leastStep(out.left, 1000, 9000));
  });
});

describe('time', () => {
  it('sounds of nothing while the clock stands', () => {
    expect(levelDb(heard(scene([way('a', towards(0), 2)]), tone(500), { ...mono, pace: 0, start: steps(1.0003) }).leftPa)).toBe(-Infinity);
  });
  it('is the same twice, at any age of the universe', () => {
    const start = moment(4_000_000_000_000_000_000n * SECOND + 12345n), one = () => heard(scene([way('a', towards(40), 7)], { sources: [source('a', 'wind-leaves')] }), emit, { start });
    const first = one();
    expect(first.left).toEqual(one().left);
    expect(levelDb(first.leftPa)).toBeGreaterThan(0);
  });
  it('sounds after a leap as if it had run there', () => {
    const run = heard(scene([way('a', towards(40), 7)]), tone(330), { start: steps(5), lengthS: 0.4 }), leapt = heard(scene([way('a', towards(40), 7)]), tone(330), { start: 0n, lengthS: 0.4, leap: { atS: 0.1, byS: 5 } });
    for (let i = 0.2 * RATE; i < 0.4 * RATE; i++) expect(Math.abs(run.left[i]! - leapt.left[i]!)).toBeLessThan(1e-3);
  });
  it.each([0.1, 1 / 750, 3.3337, -2.0007])('does not click when the clock leaps by %s s', byS => {
    const out = heard(scene([way('a', towards(0), 2)]), tone(375), { ...mono, start: steps(10), leap: { atS: 0.15, byS } });
    expect(leastStep(out.left, 7000, 8200)).toBeLessThan(1.6 * leastStep(out.left, 3000, 7000));
  });
  it('comes later by its way, to a sample', () => {
    const farM = 34.32, out = heard(scene([way('a', towards(0), farM)]), knockAt(0.05), mono), loudest = out.leftPa.reduce((best, x, i) => Math.abs(x) > Math.abs(out.leftPa[best]!) ? i : best, 0);
    expect(Math.abs(loudest / RATE - 0.05 - farM / AIR.soundMps)).toBeLessThan(1.5 / RATE);
  });
});

describe('what moves', () => {
  const hzOf = (x: Float32Array) => { let up = 0, first = 0, last = 0; for (let i = 0.1 * RATE; i < x.length; i++) if (x[i - 1]! < 0 && x[i]! >= 0) { const t = i - x[i]! / (x[i]! - x[i - 1]!); if (!up++) first = t; last = t; } return (up - 1) * RATE / (last - first); };
  it.each([60, 30])('shifts by movement alone with %s scenes a second', sceneHz => {
    const mach = 0.2, c = AIR.soundMps, sceneAt = (from: number, way1: number) => (t: bigint) => {
      const m = (from + way1 * mach * c * Number(t) / Number(SECOND)) / (1 + way1 * mach);
      return scene([way('a', towards(0), m, { shift: 1 / (1 + way1 * mach) })]);
    };
    expect(hzOf(heard(sceneAt(80, -1), tone(440), { ...mono, sceneHz }).left)).toBeCloseTo(440 / 0.8, 0);
    expect(hzOf(heard(sceneAt(40, 1), tone(440), { ...mono, sceneHz }).left)).toBeCloseTo(440 / 1.2, 0);
  });
  it('hands over to another way without a click or a chirp', () => {
    const out = heard(t => scene([way('a', towards(0), t < SECOND / 7n ? 2 : 6)]), tone(375), mono);
    expect(leastStep(out.left, 6000, out.left.length)).toBeLessThan(1.3 * leastStep(out.left, 3000, 6000));
  });
  it('keeps the wave of a source that goes while others stay', () => {
    const both = [way('a', towards(0), 2), way('b', towards(0), 2)], out = heard(t => scene(t < SECOND / 7n ? both : both.slice(1)), (s, ...rest) => tone(s.address === 'a' ? 200 : 300)(s, ...rest), mono);
    expect(leastStep(out.left, 6000, out.left.length)).toBeLessThan(1.1 * leastStep(out.left, 3000, 6000));
  });
});

describe('the late part', () => {
  const ringsS = 0.8, tail: Tail = { stepS: 0.02, size: 8, directionShare: 0, energy: Array.from({ length: 100 }, (_, k) => bandsOf(() => 0.004 * 10 ** (-6 * k * 0.02 / ringsS))) }, all = tail.energy.reduce((sum, e) => sum + e[4], 0);
  const late = heard(scene([way('a', towards(0), 2, { gain: bandsOf(() => 1e-14) })], { tail }), knockAt(0.02), { ...mono, output: 'headphones', lengthS: 1.4 });
  it.each([0, 1])('has the energy the world gave it at ear %s', ear => {
    const pa = ear ? late.rightPa : late.leftPa, energy = pa.reduce((sum, x) => sum + x * x, 0);
    expect(Math.abs(10 * Math.log10(energy / all))).toBeLessThan(1);
  });
  it('dies away as fast as the world said, band by band', () => {
    const wide = 960, steps960 = Array.from({ length: 60 }, (_, k) => { const s = spectrumOf(late.leftPa.slice(4800 + k * wide, 4800 + k * wide + 4096), RATE); return s.bandsPa2; });
    ringsFor({ ...tail, energy: steps960 }).forEach((s, b) => { expect(Math.abs(s / ringsS - 1), `${BAND_HZ[b]} Hz`).toBeLessThan(0.1); });
  });
  it('is wide: the two ears are not alike', () => {
    let both = 0, l = 0, r = 0;
    late.leftPa.forEach((x, i) => { both += x * late.rightPa[i]!; l += x * x; r += late.rightPa[i]! ** 2; });
    expect(Math.abs(both) / Math.sqrt(l * r)).toBeLessThan(0.3);
  });
});

describe('the limiter', () => {
  it('never passes full scale and lets the quiet come back at once', () => {
    const loud = heard(scene([way('a', towards(0), 2)]), (s, start, count, m) => { const out = tone(500)(s, start, count, m); if (out.ok) out.value.forEach((_, i) => { const t = Number(start) / Number(SECOND) + i / RATE; if (t > 0.1 && t < 0.103) out.value[i]! *= 300; }); return out; }, { ...mono, fullScaleDb: 84 });
    const quiet = heard(scene([way('a', towards(0), 2)]), tone(500), { ...mono, fullScaleDb: 84 });
    expect(loud.left.reduce((most, x) => Math.max(most, Math.abs(x)), 0)).toBeLessThanOrEqual(0.981);
    expect(Math.abs(levelDb(loud.left, 0.2) - levelDb(quiet.left, 0.2))).toBeLessThan(0.2);
  });
});

describe('in the room of the MCP', () => {
  const ask = (action: string, more: Readonly<Record<string, string | number>> = {}) => soundFor([action, 'animal-call'], Object.fromEntries(Object.entries({ seconds: 2, ...more }).map(([k, v]) => [k, String(v)])), 0n) as { wav: string; heard: { why: string; order: number }[]; voices: number; fullScalePa: number };
  it('hears a call by its straight way and its bounces, in two channels', () => {
    const { wav, heard: ways, voices } = ask('ears'), bytes = Buffer.from(wav, 'base64');
    expect([bytes.readUInt16LE(22), bytes.length]).toEqual([2, 44 + 8 * RATE]);
    expect(voices).toBeGreaterThan(4);
    expect(ways[0]).toMatchObject({ order: 0, why: 'heard' });
  });
  it('is louder between iron walls than between soft ones', () => {
    const power = ({ wav, fullScalePa }: ReturnType<typeof ask>) => { const b = Buffer.from(wav, 'base64'); let sum = 0; for (let i = 44; i < b.length; i += 2) sum += (b.readInt16LE(i) / 32767 * fullScalePa) ** 2; return 10 * Math.log10(sum); };
    const all = (stuff: string) => power(ask('ears', { stuff: `walls=${stuff},floor=${stuff},ceiling=${stuff}` }));
    expect(all('iron') - all('snow')).toBeGreaterThan(6);
  });
});

describe('many ways', () => {
  const many = (n: number) => scene(Array.from({ length: n }, (_, i) => way(`s${i % 64}`, towards(i * 5.6), 3 + i % 8)));
  it('mixes 64 ways in under a fifth of a core that does a thousand million sums a second', () => {
    const out = heard(many(64), tone(400), { lengthS: 0.1 });
    expect(out.voices).toBe(64);
    expect(out.opsPerBlock * RATE / 128).toBeLessThan(2.1e8);
  });
  it('makes no garbage while it mixes', () => {
    const rows = new Rows(), mixer = makeMixer(RATE), packed = packSoundScene(many(64), rows).scene, left = new Float32Array(128), right = new Float32Array(128), blocks = 1000;
    for (const [address, row] of rows.settle(many(64).sources.map(s => s.address))) for (let k = 0; k < 64; k++) layStrip(mixer.strips, row, hashString32(address), k >> 3, 0, 0, k & 7, new Float32Array(6000).fill(0.1));
    setMixerClock(mixer, 1, 0, 0, 0, 1, 0);
    applyPackedScene(mixer, packed, 1);
    const run = () => { const before = process.memoryUsage().heapUsed; for (let i = 0; i < blocks; i++) mixBlock(mixer, left, right, 128); return (process.memoryUsage().heapUsed - before) / blocks; };
    run();
    expect(run()).toBeLessThan(800);
  });
  it('drops the quietest and says so', () => {
    const { heard: told } = heardNow(many(70));
    expect(told.filter(h => h.why === 'heard')).toHaveLength(64);
    expect(Math.max(...told.filter(h => h.why !== 'heard').map(h => h.leftDb + h.rightDb))).toBeLessThanOrEqual(Math.min(...told.filter(h => h.why === 'heard').map(h => h.leftDb + h.rightDb)) + 12);
  });
  it('mutes one, or lets one alone through', () => {
    const two = scene([way('a', towards(0), 2), way('b', towards(90), 2)]), whys = (controls: Parameters<typeof heardNow>[1]) => Object.fromEntries(heardNow(two, controls).heard.map(h => [h.from, h.why === 'heard']));
    expect(whys({ muted: new Set(['a']) })).toEqual({ a: false, b: true });
    expect(whys({ solo: 'a' })).toEqual({ a: true, b: false });
    expect(levelDb(heard(two, tone(500), { ...mono, controls: { muted: new Set(['a', 'b']) } }).leftPa)).toBe(-Infinity);
  });
});

describe('what is sent', () => {
  it('keeps a source on its row while others come and go', () => {
    const rows = new Rows();
    const before = rows.settle(['a', 'b', 'c']).get('c');
    expect(rows.settle(['c', 'd']).get('c')).toBe(before);
    expect(new Set(rows.settle(['c', 'd']).values()).size).toBe(2);
  });
  it('asks for the strips each way reads, back by the longest and on by the shortest', () => {
    const now = steps(100), wanted = stripsFor([source('a')], [way('a', towards(0), 343.2)], new Map([['a', 3]]), now, 0.25, AIR).map(w => stripAt(w.nth));
    expect(wanted[0]).toEqual({ secLo: 98, secMid: 0, secHi: 0, part: 7 });
    expect(wanted.at(-1)).toEqual({ secLo: 100, secMid: 0, secHi: 0, part: 2 });
  });
  it('gives thunder its place, but not its way a second time', () => {
    const { scene: packed } = packSoundScene(scene([way('a', towards(0), 1200)], { sources: [source('a', 'thunder')] }), new Rows());
    expect([...packed.pathNumbers.slice(0, 2)]).toEqual([0, 1]);
    expect(packed.pathNumbers[6]).toBe(1);
  });
});
