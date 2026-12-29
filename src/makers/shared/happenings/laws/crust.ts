import { direction } from '../../../../core/math/geometry/cube';
import { exp } from '../../../../core/math/det';
import { unhandled } from '../../../../core/result';
import type { Crust, CrustPlace, PlateEdge } from '../../../land/planet-sites/living/gives';
import { YEAR_S } from '../../../../universe/time/clock';
import { eruptions, quakes, type QuakeMap, type Volcano, type WorldGround } from '../ground';
import type { HappeningLaw } from '../record';

const PROBE_NODES = 8;
const EDGE_DECAY_M = 2.5e5;
const INTRAPLATE_RATE = 0.0004;

// source: Bird & Kagan 2004 BSSA 94, 2380, M>=5 seismicity per 10^4 km^2 per yr scaled by plate slip speed across boundary types.
function edgeRateMultiplier(edge: PlateEdge): number {
  switch (edge) {
    case 'sinking': return 0.22;
    case 'meeting': return 0.18;
    case 'sliding': return 0.10;
    case 'spreading': return 0.04;
    case 'none': return 0;
    default: return unhandled(edge);
  }
}

function yearlyQuakeDensity(place: CrustPlace): number {
  const slipMmYr = Math.hypot(place.driftMS[0], place.driftMS[1], place.driftMS[2]) * YEAR_S * 1000;
  const speedScale = Math.min(4, Math.max(0.15, slipMmYr / 40));
  const boundary = edgeRateMultiplier(place.edge) * speedScale * exp(-Math.max(0, place.edgeM) / EDGE_DECAY_M);
  return boundary + INTRAPLATE_RATE * Math.max(0.1, place.heatWm2 / 0.09);
}

export function crustLaws(world: WorldGround, crust: Crust): { readonly quakes: HappeningLaw; readonly eruptions: HappeningLaw } | null {
  const stride = PROBE_NODES + 1;
  const yearlyPer10000Km2 = new Float32Array(6 * stride * stride);
  const volcanoes: Volcano[] = [];
  const cellM = (2 / PROBE_NODES) * world.radiusM;
  let heatSum = 0;
  let sampleCount = 0;

  for (let face = 0; face < 6; face++) {
    for (let j = 0; j <= PROBE_NODES; j++) {
      for (let i = 0; i <= PROBE_NODES; i++) {
        const u = (2 * i) / PROBE_NODES - 1;
        const v = (2 * j) / PROBE_NODES - 1;
        const dir = direction(face, u, v);
        const reading = crust.at({ direction: dir, cellM });
        if (!reading.ok) continue;
        const idx = (face * stride + j) * stride + i;
        yearlyPer10000Km2[idx] = yearlyQuakeDensity(reading.value);
        heatSum += reading.value.heatWm2;
        sampleCount++;
        if (reading.value.nearVent) {
          volcanoes.push({ place: dir, number: volcanoes.length });
        }
      }
    }
  }

  if (sampleCount === 0) return null;
  const map: QuakeMap = { nodesAcross: PROBE_NODES, yearlyPer10000Km2 };
  const heatWm2 = heatSum / sampleCount;
  return {
    quakes: quakes(world, map),
    eruptions: eruptions({ ...world, heatWm2, volcanoes }),
  };
}
