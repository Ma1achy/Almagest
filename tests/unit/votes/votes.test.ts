// Galaxies of Galaxy Zoo: the packed catalogue is read as the program that packed it says, and Find leads to a galaxy made from the votes.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { keptBack, VoteService, type VotedGalaxy } from '../../../src/makers/votes/service';
import { VotesClient, type VotesPort } from '../../../src/makers/votes/client';
import { GALAXY_TYPE_NAMES, ofType, type GalaxyType } from '../../../src/makers/votes/tools';
import { rig } from '../interface/rig';
import vectors from './gz2-catalogue.json';

const file = readFileSync('public/votes/gz2.bin'), served = (async () => new Response(new Uint8Array(file))) as unknown as typeof fetch;
const shares: number[] = [], service = new VoteService('votes', s => shares.push(s), served);
const sha = (b: Uint8Array | Float64Array | BigUint64Array) => createHash('sha256').update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)).digest('hex');

it('unpacks to the same columns, places and numbers', async () => {
  const cat = await service.catalogue(), want = vectors.sha256 as Record<string, string>; expect(shares.at(-1)).toBe(1);
  expect(cat.n).toBe(vectors.n); expect(Object.keys(cat.cols)).toEqual(vectors.fields);
  for (const f of vectors.fields) expect(sha(cat.cols[f]!), f).toBe(want[f]); for (const f of ['ra', 'dec', 'objid'] as const) expect(sha(cat[f]), f).toBe(want[f]);
  const counts = vectors.typeCounts as Record<string, number>, first = vectors.typeFirst as Record<string, number[]>;
  for (const t of GALAXY_TYPE_NAMES) { const all = ofType(cat, t); expect(all.length, t).toBe(counts[t]); expect(all.slice(0, 5), t).toEqual(first[t]); }
}, 60000);
it('makes galaxies of the kind that was asked for, the same one each time', async () => {
  const at = (type: GalaxyType, draw: number) => service.answer({ do: 'random', type, draw }), N = 40;
  // Votes are not certain, and the engine weighs them against what was measured: most of a kind show it, not all.
  const share = async (type: GalaxyType, has: (g: VotedGalaxy['made']) => boolean) => { let n = 0; for (let k = 0; k < N; k++) { const g = (await at(type, k / N))!.made; for (const [name, v] of Object.entries(g.params)) if (typeof v === 'number') expect(Number.isFinite(v), name).toBe(true); n += +has(g); } return n / N; };
  const bar = (g: VotedGalaxy['made']) => g.params.bar > .3, arms = (g: VotedGalaxy['made']) => g.params.arms > 0 && g.params.armStrength > .35;
  expect(await share('barred', bar)).toBeGreaterThan(.65); expect(await share('smooth', bar)).toBeLessThan(.15); expect(await share('a spiral', arms)).toBeGreaterThan(.8); expect(await share('irregular', arms)).toBeLessThan(.1);
  expect(await share('edge-on', g => g.cameraPatch.inclDeg > 70)).toBe(1); expect(await share('ring', g => g.params.ring > .2)).toBe(1); expect(await share('merger', g => !!g.params.mergerActive)).toBeGreaterThan(.8);
  expect(await at('merger', .3)).toEqual(await at('merger', .3));
}, 60000);
it('finds one by its number and by its place, and never one that is kept back', async () => {
  const r = vectors.rows[1]!, g = (await service.answer({ do: 'find', text: r.objid }))!; expect(g.objid).toBe(r.objid);
  expect((await service.answer({ do: 'find', text: `${r.ra}, ${r.dec}` }))!.objid).toBe(r.objid); expect(await service.answer({ do: 'find', text: '587722981741363299' })).toBeNull();
  const cat = await service.catalogue(); let held = 0; for (let i = 0; i < cat.n; i++) if (keptBack(cat.ra[i]!, cat.dec[i]!)) { held++; if (held < 12) expect(await service.answer({ do: 'find', text: String(cat.objid[i]) })).toBeNull(); } expect(held).toBeGreaterThan(0);
}, 60000);
it('is reached from Find by kind, number and place; who leaves meanwhile is not taken there', async () => {
  const r = rig(720, 450); r.m.attach(r.engine); r.run(1); r.m.settings.first = false; r.m.wake(); r.m.open('find');
  const page = r.m.search!, waiting: (() => Promise<void>)[] = [], port: VotesPort = { onmessage: null, terminate() {}, postMessage(q) { waiting.push(async () => { port.onmessage!({ data: { id: q.id, share: .4 } }); port.onmessage!({ data: { id: q.id, galaxy: await service.answer(q.ask) } }); }); } };
  Object.assign(page, { votes: new VotesClient(() => port, () => 'votes') });
  const settle = async () => { await waiting.shift()!(); await Promise.resolve(); await Promise.resolve(); };
  // Find marks a galaxy on the map; one goes there by choosing the mark.
  const go = (from: string) => { expect(r.engine.mapped).toBe(true); expect(r.engine.name()).toBe(from); r.m.goPick(); r.press('journey-now'); };
  r.m.tab(0, r.m.tabs().indexOf('Galaxies')); r.m.rows().find(x => x.name === 'Galaxy Zoo')!.run!(); expect(r.m.rows().map(x => x.name)).toEqual(['Any', 'Spiral', 'Barred', 'Many arms', 'Tight arms', 'Loose arms', 'Edge-on', 'Smooth', 'Ring', 'Irregular', 'Merging']); r.draw();
  const before = r.engine.name(); r.m.rows()[2]!.run!(); expect(r.m.rows()[2]!.lead).toBe('0 %'); await settle(); expect(r.m.page).toBeNull(); go(before); expect(r.engine.name()).toMatch(/^Galaxy Zoo \d{15,20}$/);
  r.engine.history.undo(); expect(r.engine.name()).toBe(before);
  const one = vectors.rows[1]!; r.m.open('find'); r.m.typed(one.objid); r.m.rows().find(x => x.name === 'Galaxy Zoo ' + one.objid)!.run!(); await settle(); go(before); expect(r.engine.name()).toBe('Galaxy Zoo ' + one.objid);
  // A pair with a direction or a height is a place on the ground, not in the survey.
  r.m.open('find'); r.m.typed('10 n, 20'); expect(r.m.rows().some(x => x.id.startsWith('zoo-'))).toBe(false);
  r.m.typed('10, 20'); r.m.rows().find(x => x.name === 'Galaxy Zoo 10, 20')!.run!(); await settle(); expect(r.m.page).not.toBeNull(); expect(r.engine.name()).toBe('Galaxy Zoo ' + one.objid);
  r.m.typed('galaxy zoo'); r.m.rows()[0]!.run!(); r.m.closePage(); await settle(); expect(r.engine.name()).toBe('Galaxy Zoo ' + one.objid);
}, 60000);
