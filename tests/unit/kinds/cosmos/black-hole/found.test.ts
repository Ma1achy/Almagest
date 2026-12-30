import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { useCore } from '../../../../../src/kinds/cosmos/black-hole';
import holesPlug from '../../../../../src/kinds/cosmos/black-hole/plug';
import { discRows } from '../../../../../src/kinds/cosmos/black-hole/disc/seen';
import jetsPlug from '../../../../../src/kinds/cosmos/jet/plug';
import { createJetHistoryCache, resolveJet } from '../../../../../src/kinds/cosmos/jet/resolve';
import { beadsOf } from '../../../../../src/makers/cosmos/jets/beads';
import galaxyPlug from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import lightPlug from '../../../../../src/makers/shared/light/plug';
import starsPlug from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import agesPlug from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { addressRow, keyOf, NOW, openCatalogue, placeOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { valueOf } from '../../../names/value';

const GALAXY = '10/24/-26/-27/0';
const bytes = readFileSync(new URL('../../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url));
useCore(Uint8Array.from(bytes).buffer);

it('finds an active nucleus by walking the catalogue and follows it to a disc and a jet the picture can take', async () => {
  const universe = { seed: 1, how: NONE };
  const rows = openCatalogue(universe).around(placeOf([0, 0, 0]), 22, NOW, 1e12);
  const holes = valueOf(await facesFor([holesPlug, agesPlug], universe)(holesPlug)('hole-records'));
  const jets = facesFor([jetsPlug, holesPlug, agesPlug, galaxyPlug, lightPlug], universe)(jetsPlug);
  let found: string | undefined, tried = 0;
  for (let i = 0; i < rows.count && !found && tried < 200; i++) {
    const row = addressRow(rows, i);
    if (row.path.length !== 1) continue;
    tried++;
    const answer = await holes.of({ address: keyOf(row), moment: 0n });
    const hole = answer.ok ? answer.value.holes[0] : undefined;
    if (hole?.disc && hole.eddingtonRatio! > .02) found = keyOf(row);
  }
  expect(found).toBeDefined();
  const hole = valueOf(await holes.of({ address: found!, moment: 0n })).holes[0]!;
  const tables = valueOf(await discRows(hole.disc!, 0n));
  expect(tables.hottestK).toBeGreaterThan(1000);
  expect(tables.rows.every(Number.isFinite)).toBe(true);
  const jet = valueOf(await resolveJet(jets, universe, { address: found!, moment: 0n }, createJetHistoryCache()));
  const beads = beadsOf(jet, TWELVE_BANDS.map((band, i) => ({ band, weight: 1, channel: i % 3 })));
  expect(beads.length).toBeGreaterThan(1);
  console.log(JSON.stringify({ found, tried, hole: hole.address, massKg: hole.massKg, eddington: hole.eddingtonRatio, discState: hole.discState, jetTubes: jet.tubes.map(t => t.label), jetReachKpc: jet.reachUnit * jet.unitMetres / 3.0857e19, beads: beads.length }));
}, 560000);

it('finds a pulsar by walking the stars of a galaxy, one whose wind the trace of its system draws', async () => {
  const universe = { seed: 1, how: NONE };
  const take = facesFor([holesPlug, agesPlug, starsPlug, galaxyPlug, lightPlug], universe)(holesPlug);
  const tree = valueOf(await valueOf(await take('star-tree')).of({ address: GALAXY, moment: 0n }));
  const ages = valueOf(await take('ages'));
  let found: { address: string; periodS: number; fieldG: number } | undefined, seen = 0, asked = 0, neutron = 0;
  for (let level = 7; level >= 0 && !found; level--) for (let x = -12; x < 12 && !found; x++) for (let y = -12; y < 12 && !found && asked < 3000; y++) {
    const block = tree.branches!.block(level, x, y, 0);
    if (!block.ok) continue;
    for (const star of block.value.stars) {
      seen++;
      if (found || asked >= 3000 || (star.progenitorMassSun ?? star.massSun) < 8) continue;
      asked++;
      const system = await ages.of({ address: star.address, moment: 0n });
      const dead = system.ok ? system.value.system?.system.bodies.filter(b => b.compact?.kind === 'neutron star') ?? [] : [];
      neutron += dead.length;
      const body = dead.find(b => b.compact!.field / b.day ** 2 > 1.7e11);
      if (body) found = { address: star.address + ' ' + body.id, periodS: body.day, fieldG: body.compact!.field };
    }
  }
  console.log(JSON.stringify({ seen, asked, neutron, found }));
  expect(found).toBeDefined();
}, 560000);
