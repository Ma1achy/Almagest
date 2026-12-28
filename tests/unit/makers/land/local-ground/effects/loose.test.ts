import { valueOf } from '../../../../names/value';
import { expect, it } from 'vitest';
import { EFFECTS, looseOf } from '../../../../../../src/makers/land/local-ground/effects/index';
import { makeEffect } from '../../../../../../src/makers/land/local-ground/effects/grid';
import { keptOf } from '../../../../../../src/makers/land/local-ground/kept';

it('throws them only where the state calls for it', () => {
  const kinds = Object.fromEntries(Object.entries(EFFECTS).map(([n, e]) => { const { eye, look } = valueOf(keptOf(e.on)); return [n, looseOf(e, eye, look, () => 0).length]; }));
  expect(kinds).toEqual({ aurora: 0, 'aurora-breakup': 0, 'aurora-corona': 0, 'aurora-orbit': 0, 'aurora-plane': 0, 'aurora-quiet': 0, 'aurora-ribbon': 0, mirage: 0, sparkle: 0, spindrift: 1, halo: 0, pillar: 0, 'wet-tor': 0, 'canyon-dawn': 0, 'canyon-dusk': 0, 'night-cloud': 0, cloudlets: 0, 'river-glint': 0, 'moon-ring': 0, 'canyon-moon': 0, pollen: 2, fireflies: 1, 'wood-mist': 0, geyser: 1, devil: 0, rockfall: 1 }); expect(makeEffect('geyser').loose).toBe(26000); expect(makeEffect('halo').loose).toBe(0);
}, 60000);
