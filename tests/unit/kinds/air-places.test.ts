import { expect, it } from 'vitest';
import { inPicture } from '../../../src/fauna/aloft/picture';
import { PICTURES } from '../../../src/fauna/aloft/pictures';
import old from './air-places.old.json';

/**
 * Who floats where in the pictures of the life in the clouds, by the old program (cloud/cloud-life, herd.ts and views.py) at the picture's moment and ten seconds on: how many, their seeds together, then, each with a weight of its own, places in m from
 * the eye, bearings, sizes, moments, winds, folds, glows. Not held: small guests on a great skin. They have their maker's seats, but which sort sits where was the chance of another generator.
 */
const OLD = old as Record<string, number[]>;
it('has every picture with life in it', () => { expect(new Set(Object.keys(OLD).map(k => k.split(' ')[0]))).toEqual(new Set(Object.keys(PICTURES).filter(k => PICTURES[k]!.herds.length || PICTURES[k]!.more?.length))); });
it.each(Object.entries(OLD))('%s: everyone is where the old program had them', (key, was) => {
  const [name, t] = key.split(' ') as [string, string], p = PICTURES[name]!, n = p.herds.reduce((a, h) => a + h.n, 0) + (p.more?.length ?? 0), all = inPicture(name, Number(t)).slice(0, n), s = new Array<number>(18).fill(0), most = new Array<number>(18).fill(0); let seeds = 0;
  all.forEach((a, i) => { const w = i * 7919 % 101 + 1, b = a.body; seeds += b.seed ?? 0; [...a.at, ...a.axes.flat(), a.size, b.t ?? 0, ...(b.wind ?? [0, 0]), b.fold ?? 0, b.glow ?? 1].forEach((v, k) => { s[k]! += w * v; most[k]! += w * Math.abs(v); }); });
  expect([all.length, seeds]).toEqual(was.slice(0, 2)); s.forEach((v, k) => expect(Math.abs(v - was[k + 2]!), `number ${k}`).toBeLessThan(1e-6 * most[k]! + 1e-6));
});
