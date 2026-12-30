import { expect, it } from 'vitest';
import { heard, RATE, record, spectrum, db } from '../../../tests/unit/engine/sound/ask';
import { listed } from '../../makers/shared/sound/events';
import { loudestHz, middleHz } from '../../makers/shared/sound/wave/spectrum';
import { steps } from '../../universe/time/clock';

it('follows actual firing rate even under partial load', () => {
  const drive = record('ship-hull');
  const tone = heard({ ...drive, parts: [drive.parts[0]!] }, { causes: { turnsPerMinute: 2400, throttle: 0.3 } });
  expect(Math.abs(loudestHz(spectrum(tone)) - 120)).toBeLessThan(4);
});
it('changes pitch with temper and changes resonances with tract length', () => {
  const call = (temper: number, tractM: number) => heard('animal-call', { causes: { temper, tractM }, count: RATE * 3 });
  expect(middleHz(spectrum(call(1, 0.1)))).toBeGreaterThan(middleHz(spectrum(call(1, 0.25))));
  const callHigh = call(1, 0.16);
  expect(call(0, 0.16).some((x,i) => x !== callHigh[i])).toBe(true);
 
});
it('gathers foam around the breaking crest instead of hissing through slack water', () => {
  const surf = record('surf'), foam = surf.parts.find(p => p.name === 'foam')!;
  const x = heard({ ...surf, parts: [foam] }, { count: 8 * RATE });
  const levels = Array.from({ length: 16 }, (_, i) => db(x.slice(i * RATE / 2, (i + 1) * RATE / 2)));
  expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(14);
});
it('a single stone bounces, rolls and stops', () => {
  const events = listed([{ kind: 'strike', at: 0n, energyOverMean: 1, seed: 7 }]);
  const x = heard('rock-fall', { count: RATE * 4, events });
  expect(db(x.slice(RATE / 4, RATE))).toBeGreaterThan(20);
  expect(x.slice(3 * RATE).every(v => v === 0)).toBe(true);
});
it('keeps a ten minute offset distinct and the same cut bit exact', () => {
  for (const id of ['rain-roof','wind-chimney','ice-crack','drip','hinge','sail','rope','rain-cloth','wind-wall','bubbles']) {
    const first = heard(id, { count: 4*RATE }), later = heard(id, { count: 4*RATE, start: steps(600) });
    expect(first.every(Number.isFinite),id).toBe(true);
    expect(first.some((x,i) => x !== later[i]),id).toBe(true);
    expect(heard(id,{start:steps(1),count:RATE}).every((v,i)=>v===first[i+RATE]),id).toBe(true);
  }
});
it('keeps a material signature on the same plate and a falling pitch along ice', () => {
  const hits = listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed: 2 }]);
  const spectra = ['metal', 'wood', 'pottery', 'glass'].map(stuff => Math.round(middleHz(spectrum(heard(stuff+'-strike', { events: hits })))));
  expect(new Set(spectra).size).toBe(4);
  const ice = heard('ice-crack', { events: listed([{ at: 0n, kind: 'burst', energyOverMean: 1, seed: 2 }]) });
  expect(db(ice.slice(4500, 7800))).toBeGreaterThan(20);
  expect(middleHz(spectrum(ice.slice(2300, 4300)))).toBeGreaterThan(2*middleHz(spectrum(ice.slice(4800, 7800))));
});

it('hears the compliance of the sole even when the ground hardly yields', () => {
  expect(db(heard('footstep', { stuffs: { ground: 'granite' }, count: RATE * 2 }))).toBeGreaterThan(20);
});

it('radiates from the whole channel between bends', () => {
  const events = listed([{ kind: 'burst', at: 0n, energyOverMean: 1, seed: 3 }]);
  const roll = heard('thunder', { events, count: 12 * RATE });
  const start = roll.findIndex(x => x !== 0);
  let gap = 0, longest = 0;
  for (let i = start; i < start + 4 * RATE; i++) {
    gap = roll[i] === 0 ? gap + 1 : 0;
    longest = Math.max(longest, gap);
  }
  expect(longest).toBeLessThan(RATE / 20);
});

it('derives the splash from the falling mass and the wake from the wind load', () => {
  const drop = record('drip'), splash = { ...drop, parts: drop.parts.filter(p => p.law === 'crackle') };
  const hit = listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed: 3 }]);
  const level = (radiusM: number) => db(heard(splash, { causes: { radiusM }, events: hit }));
  expect(level(0.002) - level(0.001)).toBeCloseTo(10 * Math.log10(8), 3);
  const wall = record('wind-wall');
  const wake = (loadRms: number) => db(heard({ ...wall, parts: wall.parts.map(p => ({ ...p, numbers: { ...p.numbers, loadRms } })) }));
  expect(wake(0.2) - wake(0.1)).toBeCloseTo(20 * Math.log10(2), 3);
});
