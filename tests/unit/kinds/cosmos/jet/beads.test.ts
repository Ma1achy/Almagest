import { expect, it } from 'vitest';
import { beadsOf } from '../../../../../src/makers/cosmos/jets/beads';
import { jetBandPower } from '../../../../../src/makers/cosmos/jets/march';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { resolveJet, createJetHistoryCache } from '../../../../../src/kinds/cosmos/jet/resolve';
import jetsPlug from '../../../../../src/kinds/cosmos/jet/plug';
import holesPlug from '../../../../../src/kinds/cosmos/black-hole/plug';
import agesPlug from '../../../../../src/session/ages/plug';
import galaxyPlug from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import lightPlug from '../../../../../src/makers/shared/light/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

it('keeps the power of a jet of the seeded universe in its balls', async () => {
  const universe = { seed: 1, how: NONE };
  const take = facesFor([jetsPlug, holesPlug, agesPlug, galaxyPlug, lightPlug], universe)(jetsPlug);
  const record = valueOf(await resolveJet(take, universe, { address: '10/24/-26/-27/0', moment: 0n }, createJetHistoryCache()));
  const windows = TWELVE_BANDS.map((band, i) => ({ band, weight: 1, channel: i % 3 }));
  const beads = beadsOf(record, windows);
  expect(beads.length).toBeGreaterThan(1);
  for (const channel of [0, 1, 2]) {
    const sum = beads.reduce((all, bead) => all + bead.watts[channel]!, 0);
    expect(sum / windows.filter(w => w.channel === channel).reduce((all, w) => all + jetBandPower(record, w.band).totalWatts, 0)).toBeCloseTo(1, 6);
  }
}, 120000);
