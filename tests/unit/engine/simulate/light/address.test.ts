import { describe, it, expect } from 'vitest';
import { gives, TWELVE_BANDS, bandFromUm, telescopeFeed, type ContactOcclusionFace, sourcesForPlace } from '../../../../../src/makers/shared/emission-reflection/index';
import { contactShade } from '../../../../../src/engine/simulate/light/contact-shade';
import type { Frame } from '../../../../../src/core/physics/frames/coordinates';
import { AU, SUN_M } from '../../../../../src/universe/systems/record';

describe('addresses, redshift and what stands in the way', () => {
  it('refuses what it does not have instead of making something up', () => {
    for (const address of ['star:7', 'town:5', 'sample:gas:warm', 'sample:ground:marble', 'sample:world:pluto', 'galaxy:0/0/0/0/0', 'galaxy:8/999999/0/0/4000']) {
      const res = gives(address, 0n, TWELVE_BANDS[5]!);
      expect(res.ok, address).toBe(false);
    }
  });

  it('keeps the flux of the whole band over redshift', () => {
    const observed = bandFromUm(0.45, 0.55);
    if (!observed.ok) return;
    const z = 1, distanceM = 3e25;
    const near = telescopeFeed('sample:galaxy:spiral', distanceM, z, 6.5, 0n, observed.value);
    expect(near.ok).toBe(true);
    if (!near.ok) return;
    const rest = gives('sample:galaxy:spiral', 0n, near.value.restBand);
    if (!rest.ok) return;
    const width = observed.value.nuHiHz - observed.value.nuLoHz;
    const flux = near.value.fluxDensityJy * 1e-26 * width;
    expect(flux / (rest.value.totalWatts * near.value.igmTransmission / (4 * Math.PI * distanceM ** 2))).toBeCloseTo(1, 9);
  });

  it('hides a source behind what contact hits', () => {
    const asked: number[] = [];
    const shade = (state: 'hit' | 'free') => contactShade({
      cast: ask => {
        asked.push(Math.hypot(...ask.wayM));
        return state === 'free' ? { state, distanceM: 1000 } : { state: 'hit', what: 'wall' };
      },
    }, { frame: {} as Frame, cell: [0, 0, 0], offset: [0, 0, 0] }, 1000);
    const ask = (contact: ContactOcclusionFace) => sourcesForPlace({
      observerPositionM: [0, 0, 0], moment: 0n, band: TWELVE_BANDS[5]!, contact,
      candidates: [{ id: 'sun', address: 'sample:star:7', positionAt: [0, 0, AU], radiusM: SUN_M }],
    });
    const hidden = ask(shade('hit')), open = ask(shade('free'));
    expect(hidden.ok && hidden.value.totalIrradianceWm2).toBe(0);
    expect(hidden.ok && hidden.value.hidden[0]!.hiddenBehind).toBe('wall');
    expect(open.ok && open.value.totalIrradianceWm2).toBeGreaterThan(0);
    expect(asked[0]).toBeCloseTo(1000, 6);
  });
});
