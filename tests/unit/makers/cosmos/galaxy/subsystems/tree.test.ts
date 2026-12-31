import type { StarLifeTree } from '../../../../../../src/makers/life/star-life/gives';
import { expect, it } from 'vitest';
import { draw } from '../../../../../../src/core/random/chain';
import { heaviestLivingMsun } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/structures';
import { MIN_STAR_MASS_SUNS } from '../../../../../../src/universe/ages/stellar-track';
import { NONE } from '../../../../../../src/universe/common';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { galaxySeed, starSeed } from '../../../../../../src/universe/address';
import { HOME } from '../../../../../../src/universe/address/home';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { drifterCellOf } from '../../../../../../src/universe/births/drifters';
import { left } from '../../../../../../src/universe/systems/stars/remnant';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import nebulae from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/plug';
import stars from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { catalogueLight } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/field';
import type { StellarSum, TreeStar } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';

const universe = { seed: 1, how: NONE };
const faces = facesFor([galaxy, nebulae, stars], universe);
const address = '10/273/448/247/0', moment = 0n;
function check(parent: StellarSum, children: readonly (StellarSum | TreeStar)[]) {
  expect(children.reduce((sum, child) => sum + ('count' in child ? child.count : 1), 0)).toBe(parent.count);
  for (const key of ['massSun', 'lightLsunR'] as const) {
    expect(children.reduce((sum, child) => sum + child[key], 0) / parent[key]).toBeCloseTo(1, 10);
  }
}
async function treeAt(address: string) {
  const face = await faces(stars)('star-tree');
  if (!face.ok) throw Error(face.error.kind);
  const result = await face.value.of({ address, moment });
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

it('conserves galaxy mass, light and integer counts down to real addresses, including cluster members', async () => {
  const tree = await treeAt(address), branches = tree.branches!;
  check(branches, [...branches.cells, ...branches.clusters]);
  const biggest = (a: StellarSum, b: StellarSum) => b.count - a.count;
  let node = [...branches.cells].sort(biggest)[0]!;
  while (node.children().length) {
    const children = [...node.children()].sort(biggest);
    check(node, children);
    node = children[0]!;
  }
  const members = node.stars();
  check(node, members);
  expect(new Set(members.map(star => star.ageGyr)).size).toBeGreaterThan(1);
  expect(new Set(members.map(star => star.massSun)).size).toBeGreaterThan(1);
  const living = members.filter(star => star.progenitorMassSun === undefined);
  const remnants = members.filter(star => star.progenitorMassSun !== undefined);
  expect(living.length).toBeGreaterThan(0);
  expect(remnants.length).toBeGreaterThan(0);
  for (const star of living) {
    expect(star.massSun).toBeGreaterThanOrEqual(MIN_STAR_MASS_SUNS);
    expect(star.massSun).toBeLessThanOrEqual(heaviestLivingMsun(star.ageGyr));
  }
  for (const star of remnants) {
    const seed = starSeed(galaxySeed(universe.seed, HOME), star.place);
    const expectedMassSun = left(star.progenitorMassSun!, star.ironDex, draw(seed, 'star.left'));
    expect(star.massSun / expectedMassSun).toBeCloseTo(1, 3);
  }
  const first = members[0]!;
  expect(branches.star(first.address)).toEqual({ ok: true, value: first });
  const redLight = await catalogueLight.from({ address: first.address, moment }, faces(stars));
  if (!redLight.ok) throw Error(redLight.error.kind);
  expect(redLight.value()).toBe(first.lightLsunR);
  expect(tree.near(first.atPc, 0, 1)).toEqual([first]);
  const { starLife } = tree as StarLifeTree;
  const host = starLife.locate(placeKey({ galaxy: address, star: first.place, body: 'B' }));
  if (!host.ok) throw Error(host.error.kind);
  expect(host.value.address).toBe(first.address);
  expect(host.value.gasPerCm3).toBeGreaterThan(0);
  expect(starLife.within(first.atPc, 0)).toEqual({ ok: true, value: [host.value] });
  expect(tree.near([0, 0, 0], 10, 5)).toHaveLength(5);
  expect(branches.star(first.address)).toEqual({ ok: true, value: first });
  expect(branches.star('elsewhere>8/0/0/0/0').ok).toBe(false);
  const young = branches.clusters.find(group => group.kind === 'young-cluster' && group.count < 2000)!;
  const group = Array.from({ length: young.count }, (_, i) => {
    const star = young.member(i);
    if (!star.ok) throw Error(star.error.kind);
    return star.value;
  });
  check(young, group);
  expect(branches.star(group.at(-1)!.address)).toEqual({ ok: true, value: group.at(-1) });
  expect(young.member(young.count).ok).toBe(false);
  const old = branches.clusters.find(group => group.kind === 'globular-cluster')!;
  expect(old.member(0).ok).toBe(true);
  const slots = Array.from({ length: 8 }, (_, i) => placeKey({ galaxy: address, star: drifterCellOf(first.place, i) }));
  expect(slots.some(key => branches.drifter(key).ok)).toBe(true);
  for (const [slot, key] of slots.entries()) {
    const sample = node.drifter(slot);
    expect(sample).toEqual(branches.drifter(key));
    if (sample.ok) expect(sample.value.atPc.every((x, i) => Math.abs(x - node.atPc[i]!) <= node.edgePc / 2)).toBe(true);
  }
  expect(node.drifter(-1)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(node.drifter(1024)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(slots.every(key => !branches.star(key).ok)).toBe(true);
});

it('walks from the nebula to its own source through separate bare plugs', async () => {
  const key = 'record/usual-spiral';
  const field = await faces(nebulae)('nebulae');
  if (!field.ok) throw Error(field.error.kind);
  const answer = await field.value.of({ address: key, moment });
  if (!answer.ok) throw Error(answer.error.kind);
  const front = answer.value.children.find(child => child.source)!;
  const target = front.source!;
  const args = ['at', target.address];
  const star = await stars.verbs[0]!.answer({ ...universe, take: faces(stars), args, address: key, moment, flags: {} });
  expect(star).toMatchObject({ ok: true, value: target });
  expect(target.massSun).toEqual(front.progenitorMassMsun);
});

it('traces the strongest catalogue front to a live star and gas at the same moment', async () => {
  const result = await nebulae.verbs[0]!.answer({ ...universe, take: faces(nebulae), moment, address, flags: {}, args: ['why', address] });
  if (!result.ok) throw Error(JSON.stringify(result.error));
  if (!('front' in result.value) || !('source' in result.value)) throw Error('Expected a traced region');
  expect([result.value.front.address, result.value.source.address]).toMatchInlineSnapshot(`
    [
      "10/273/448/247/0>1/127/0/164/2147483648>hii-region",
      "10/273/448/247/0>1/127/0/164/2147483648",
    ]
  `);
  expect(result.value).toMatchObject({ galaxy: address, momentTicks: '0', source: { address: expect.stringContaining(address) },
    front: { form: 'hii-region' }, surrounding: { darkMsunPc3: expect.any(Number) } });
});

it('lists clusters with their first stellar address and checks the census inputs', async () => {
  const ask = { ...universe, take: faces(stars), moment, address, flags: {} };
  expect(stars.doctor({ ...ask, seed: NaN })).toMatchObject({ state: 'fails' });
  expect(stars.doctor({ ...ask, address: ' ' + address })).toMatchObject({ state: 'fails' });
  expect(stars.doctor(ask)).toMatchObject({ next: 'star-tree sum ' + address });
  const result = await stars.verbs[0]!.answer({ ...ask, args: ['clusters', address, '0', '0', '0', '10000', '2'] });
  if (!result.ok || !Array.isArray(result.value)) throw Error('Expected clusters');
  expect(result.value).toHaveLength(2);
  const [closest, next] = result.value;
  if (!closest || !next) throw Error('Expected a pair of clusters');
  expect(closest.distancePc).toBeLessThanOrEqual(next.distancePc);
  expect(closest.first).toMatch(/^10\/273\/448\/247\/0>/);
});
