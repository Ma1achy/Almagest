import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stream } from '../../../../../src/core/stream/index';
import { hear, solidsFor, soundNamed } from '../../../../../src/engine/sound/hear';
import { mediumNamed } from '../../../../../src/engine/sound/medium/media';
import { soundFor } from '../../../../../src/ui/sound/agent.dev';
import { CROWDS, crowdOf } from '../../../../../src/makers/shared/sound/crowds';
import { renderFarSum, sumOf } from '../../../../../src/makers/shared/sound/far-sum';
import { deviceSound, hornInWind, partOfWord, peopleVoice, rocketSound, type SoundWord } from '../../../../../src/makers/shared/sound/read-records';
import { SOUND_RECORDS } from '../../../../../src/makers/shared/sound/records/catalogue';
import { listed } from '../../../../../src/makers/shared/sound/events';
import { blendRecords, varyRecord } from '../../../../../src/makers/shared/sound/records/form';
import { wavOf } from '../../../../../src/makers/shared/sound/wav.dev';
import { steps } from '../../../../../src/universe/time/clock';
import { db, heard, medium, RATE, record, spectrum, sure } from '../../../engine/sound/ask';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const why = (answer: { ok: boolean; error?: { kind: string } }) => answer.ok ? 'fine' : answer.error!.kind;

describe('far off, many are one with the power of all, band by band', () => {
  it.each(CROWDS)('%s', name => {
    const crowd = crowdOf(name, 8, SOUND_RECORDS), place = { outside: medium('earth-air') }, count = 8 * RATE;
    const sum = sure(sumOf(crowd, 303, RATE, (m, seed, lengthS) => hear(m.record, { seed, start: 0n, count: Math.round(lengthS * RATE), sampleRateHz: RATE, causes: m.causes }, place)));
    const near = new Float32Array(count);
    crowd.members.forEach((m, k) => { for (let i = 0; i < m.count; i++) sure(hear(m.record, { seed: stream(77 + k, 'test.near', i), start: steps(3), count, sampleRateHz: RATE, causes: m.causes }, place)).pressurePa.forEach((x, s) => { near[s]! += x; }); });
    const all = spectrum(near), far = spectrum(renderFarSum(sum, 5, 0n, count, RATE).pressurePa);
    expect(Math.abs(10 * Math.log10(far.powerPa2 / all.powerPa2))).toBeLessThan(2);
    all.bandsPa2.forEach((power, b) => { if (power > 0.003 * all.powerPa2) expect(Math.abs(10 * Math.log10(far.bandsPa2[b]! / power)), `band ${b}`).toBeLessThan(4); });
  });
});

describe('records', () => {
  it('sound in their own medium, and none marks what lives', () => {
    for (const [id, r] of SOUND_RECORDS) {
      expect(db(heard(r, { count: 4 * RATE, start: steps(20), events: id === 'thunder' ? listed([{ at: steps(18), kind: 'burst', energyOverMean: 1, seed: 2 }]) : undefined })), id).toBeGreaterThan(20);
      expect(`${id} ${r.summary}`).not.toMatch(/\b(living|alive|creature|alien|bird|deer)\b/i);
    }
  });
  it('vary within their bounds, the first left as it was', () => {
    const first = record('wind-needles'), before = JSON.stringify(first), a = varyRecord(first, 42, 0.5, 'a');
    expect(JSON.stringify(first)).toBe(before); expect(varyRecord(first, 42, 0.5, 'a')).toEqual(a);
    expect(a.causes.windMs!.value).not.toBe(varyRecord(first, 43, 0.5, 'a').causes.windMs!.value); expect(a.parts[0]!.numbers.widthM).toBeLessThanOrEqual(0.0022);
  });
  it('mix where there is a way between, and say where there is none', () => {
    const leaves = record('wind-leaves'), rock = record('wind-rock'), both = sure(blendRecords(leaves, rock, 0.5, 'both'));
    expect(Math.abs(spectrum(heard(both, { count: 4 * RATE, causes: { gustShare: 0 } })).powerPa2 / ((spectrum(heard(leaves, { count: 4 * RATE, causes: { gustShare: 0 } })).powerPa2 + spectrum(heard(rock, { count: 4 * RATE, causes: { gustShare: 0 } })).powerPa2) / 2) - 1)).toBeLessThan(0.35);
    expect(why(blendRecords(record('rain-soil'), record('rain-rock'), 0.5, 'x'))).toBe('no-way-between'); expect(why(blendRecords(leaves, record('thunder'), 0.5, 'x'))).toBe('no-way-between');
  });
});

describe('what the made things already say', () => {
  it('devices: every word of every one', () => {
    const all = Object.entries(json('src/makers/life/alien/machines/records.json') as Record<string, { vars?: { per?: { v?: number } }; sound?: SoundWord[] }>).filter(([, d]) => d.sound?.length), words = new Set(all.flatMap(([, d]) => d.sound!.map(w => w.what)));
    expect([...words].sort()).toEqual(['click', 'creak', 'drip', 'hum', 'ring', 'rush', 'thud']);
    for (const [id, d] of all) expect(db(heard(sure(deviceSound(id, d.sound!, d.vars?.per?.v ?? 2)), { count: 24000, start: steps(1) })), id).not.toBeNaN();
    expect(why(partOfWord({ what: 'whistle' }, 0, 2))).toBe('no-such-sound-word'); expect(why(partOfWord({ what: 'hum', per: '=sin(per)' }, 0, 2))).toBe('not-a-period');
  });
  it('a word keeps its pitch whatever it is made of', () => {
    const bell = sure(deviceSound('bell', [{ what: 'ring', per: 9, f: 440, long: 2, loud: 1 }], 2));
    for (const metal of ['copper', 'worn steel']) { const x = heard(bell, { count: 9 * RATE, stuffs: { bell: metal } }), s = spectrum(x), at = 440 / s.stepHz; expect(Math.max(...s.binsPa2.slice(at - 2, at + 3))).toBeGreaterThan(20 * s.binsPa2[Math.round(at * 1.5)]!); }
  });
  it('peoples, rockets and horns, or why not', () => {
    const people = 'src/makers/built/made/records/base/peoples/', city = json(`${people}harbour-city-now.json`);
    expect(db(heard(sure(peopleVoice(city)), { count: 4 * RATE }))).toBeGreaterThan(30);
    expect(why(peopleVoice(json('src/makers/built/made/records/instruments/peoples/toll.json')))).toBe('no-voice-known');
    const craft = 'src/makers/built/made/records/craft/', load = (name: string) => json(craft + name);
    expect(db(heard(sure(rocketSound(load('reuse/methane-seven.json')))))).toBeGreaterThan(db(heard(sure(rocketSound(load('launch/stone-boat.json'))))) + 20);
    expect(why(rocketSound(load('planets/kiln-barge.json')))).toBe('no-thrust-said'); expect(readdirSync(craft, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.json') && !name.startsWith('peoples/')).length).toBeGreaterThan(10);
    expect(why(hornInWind(json('src/makers/built/made/records/instruments/sound/stone-conch.json')))).toBe('fine');
  });
});

describe('what is asked wrongly is told', () => {
  const ask = { seed: 1, start: 0n, count: 100, sampleRateHz: RATE }, here = { outside: medium('earth-air') };
  it.each([
    ['no-such-sound', () => soundNamed('nothing')], ['no-such-medium', () => mediumNamed('soup')], ['no-such-material', () => solidsFor(record('footstep'), { ground: 'cheese' })], ['no-such-slot', () => solidsFor(record('footstep'), { floor: 'basalt' })],
    ['no-such-cause', () => hear(record('footstep'), { ...ask, causes: { colour: 1 } }, here)], ['cause-outside-range', () => hear(record('footstep'), { ...ask, causes: { weightKg: -4 } }, here)], ['heard-only-inside-the-hull', () => hear(record('ship-hull'), ask, here)],
  ] as const)('%s', (kind, call) => { expect(why(call())).toBe(kind); });
  it('by the verb in words', () => {
    expect(() => soundFor(['hear', 'footstep'], { stuff: 'ground=cheese' }, 0n)).toThrow(/no such material.*cheese/); expect(() => soundFor(['far', 'crowd'], {}, 0n)).toThrow(/wood/); expect(() => soundFor(['hear', 'fire'], { change: 'powerKw' }, 0n)).toThrow(/NAME=VALUE/);
    const told = soundFor(['hear', 'stone-knock'], { seconds: '0.5', at: '12' }, 0n) as { wav: string; heardAtM: number };
    expect(atob(told.wav.slice(0, 16)).slice(0, 4)).toBe('RIFF'); expect(told.heardAtM).toBe(1);
  });
  it('a WAV holds every sample once, at a scale it tells', () => { const { bytes, fullScalePa } = wavOf([Float32Array.of(0, 0.5, -0.25)], RATE), view = new DataView(bytes.buffer); expect(bytes.length).toBe(50); expect(view.getInt16(46, true) / 32767 * fullScalePa).toBeCloseTo(0.5, 4); expect(view.getInt16(48, true) / 32767 * fullScalePa).toBeCloseTo(-0.25, 4); });
});
