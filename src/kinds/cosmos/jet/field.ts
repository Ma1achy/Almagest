import { across, cross, dot, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import { BAND_WAVELENGTHS_UM } from '../../../makers/cosmos/jets/bands';
import { buildTorusOpticalDepthTable, torusEscapeAtDirection } from '../../../makers/cosmos/jets/nucleus';
import type { JetSystemRecord } from '../../../makers/cosmos/jets/record';
import { sampleFlowTube } from '../../../makers/cosmos/jets/tube';
import type { Answer, FaceName, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { NONE } from '../../../universe/common';
import { pasts } from '../../../makers/cosmos/holes/past';
import { resolveJet } from './resolve';

const RADIO_BANDS = BAND_WAVELENGTHS_UM.radioGHz;

interface JetFieldSite {
  readonly point: { readonly discKpc?: readonly [number, number, number] };
}

type JetFieldSampler = (site: JetFieldSite) => number | undefined;

async function resolveGalaxyHeart(asked: PlaceAsked, take: Take): Promise<Answer<JetSystemRecord>> {
  const parts = placeParts(asked.address);
  if (!parts.ok) return failed({ kind: 'nothing-there' as const, address: asked.address, what: 'a galaxy' });
  return resolveJet(take, { seed: 1, how: NONE }, { ...asked, address: parts.value.galaxy }, pasts());
}

export const jetRadioFluxField = {
  id: 'galaxy.jetRadioFlux',
  name: 'Nuclear jet and lobe 1.4 GHz brightness',
  unit: 'relative emissivity',
  scale: 'galaxy' as const,
  family: 'physics' as const,
  shape: 'halo' as const,
  colour: 'powers of ten' as const,
  range: 'sample' as const,
  state: 'used' as const,
  finest: 'jet tube radius',
  cost: 'one tube evaluation per point',
  source: 'Relativistic synchrotron and Jaffe-Perola ageing',
  reads: [] as readonly string[],
  faces: ['ages', 'holes', 'galaxy'] as readonly FaceName[],
  from: async (asked: PlaceAsked, take: Take): Promise<Answer<JetFieldSampler>> => {
    const resolved = await resolveGalaxyHeart(asked, take);
    if (!resolved.ok) return resolved;
    const record = resolved.value;
    if (record.domain !== 'galactic-heart' || !record.tubes.length) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'synchrotron jet lobes' });
    }
    const viewDir: Vec3 = [0, 1, 0];
    const right: Vec3 = [1, 0, 0];
    const up: Vec3 = [0, 0, 1];
    return succeeded(({ point }) => {
      if (!point.discKpc) return;
      const p: Vec3 = [point.discKpc[0], point.discKpc[1], point.discKpc[2]];
      let total = 0;
      for (const tube of record.tubes) {
        total += sampleFlowTube(tube, p, viewDir, 0, RADIO_BANDS, right, up).channels[1];
      }
      return total > 0 ? total : undefined;
    });
  },
};

export const torusEscapeField = {
  id: 'galaxy.torusEscape',
  name: 'Nuclear UV escape through clumpy dust ring',
  unit: 'share',
  scale: 'galaxy' as const,
  family: 'physics' as const,
  shape: 'halo' as const,
  colour: 'linear' as const,
  range: [0, 1] as readonly [number, number],
  state: 'used' as const,
  finest: 'spherical torus table',
  cost: 'one spherical lookup per point',
  source: 'Clumpy nuclear dust torus optical depth table',
  reads: [] as readonly string[],
  faces: ['ages', 'holes', 'galaxy'] as readonly FaceName[],
  from: async (asked: PlaceAsked, take: Take): Promise<Answer<JetFieldSampler>> => {
    const resolved = await resolveGalaxyHeart(asked, take);
    if (!resolved.ok) return resolved;
    const ring = resolved.value.dustRing;
    if (!ring) return failed({ kind: 'nothing-there', address: asked.address, what: 'a dusty nuclear ring' });
    const table = buildTorusOpticalDepthTable(ring, 0, [32, 20, 24]);
    const axisZ = unit(ring.axis);
    const axisX = across(axisZ);
    const axisY = cross(axisZ, axisX);
    return succeeded(({ point }) => {
      if (!point.discKpc) return;
      const d = unit([point.discKpc[0], point.discKpc[1], point.discKpc[2]]);
      if (d[0] === 0 && d[1] === 0 && d[2] === 0) return;
      const localDir: Vec3 = [dot(d, axisX), dot(d, axisY), dot(d, axisZ)];
      return torusEscapeAtDirection(table, localDir);
    });
  },
};

export const jetFields = [jetRadioFluxField, torusEscapeField];
