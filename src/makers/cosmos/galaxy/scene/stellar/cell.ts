import * as det from '../../../../../core/math/det';
import { PC_PER_KPC, type Vec3 } from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { Moment } from '../../../../../universe/time/clock';
import type { GalaxyLaws } from '../../laws/face';
import { starTreePopulationAt } from '../../laws/local/matter';
import { meetingGridAt, sampleMeetingMatter } from '../../laws/local/parcels';
import { mapPositionKpc, meetingElapsedMyr, sceneAtMyr } from '../../laws/structure/meetings';
import type { Vec3Kpc } from '../../laws/types';
import { stellarML } from '../../physics/galaxy-model';
import { footprint } from '../../physics/gas/footprint';
import { inKiloparsecs, reading } from '../../physics/reading';
import { newMapSample } from '../deformation';
import { galaxyScale } from '../units';

export interface StellarDensity {
  readonly starsPerPc3: number;
  readonly massSunPc3: number;
  readonly lightLsunRPc3: number;
  readonly oldMassSunPc3: number;
  readonly oldLightLsunRPc3: number;
}

interface MovedSpheroid {
  readonly coreKpc: Vec3Kpc;
  readonly bulgeMassMsun: number;
  readonly aBulgeKpc: number;
  readonly qBulge: number;
  readonly haloMassMsun: number;
  readonly aHaloKpc: number;
  readonly oldMl: number;
}

function meetingSpheroids(laws: GalaxyLaws, moment: Moment): MovedSpheroid[] {
  const meeting = laws.meeting!;
  const elapsed = meetingElapsedMyr(meeting.referenceMoment, moment, meeting.baseTimeMyr);
  const scene = sceneAtMyr(meeting, elapsed);
  const sample = newMapSample();
  return scene.galaxies.map(({ spec, map }) => {
    const p = spec.params;
    const unitKpc = galaxyScale(p);
    const totalMassMsun = p.intrinsicLum1e6LsunR * 1e6 * 2.2;
    const bulgeShare = Math.min(0.95, Math.max(0, p.bulge));
    const coreKpc = mapPositionKpc(map, meeting.kpcPerSceneUnit, [0, 0, 0], true, 'star', 0, sample);
    const qBulge = Math.max(0.38, p.bulgeFlat);
    const aBulgeKpc = Math.max(0.08, (p.bulgeSize * unitKpc) / 1.8153);
    const rdKpc = Math.max(0.25, 0.55 * unitKpc);
    return {
      coreKpc,
      bulgeMassMsun: totalMassMsun * bulgeShare,
      aBulgeKpc,
      qBulge,
      haloMassMsun: 0.015 * totalMassMsun,
      aHaloKpc: 2.8 * rdKpc,
      oldMl: Math.max(0.9, stellarML(9.95, -0.1)),
    };
  });
}

function spheroidOldDensity(spheroids: readonly MovedSpheroid[], pointKpc: Vec3Kpc): { massMsunPc3: number; lightLsunPc3: number } {
  let massMsunPc3 = 0, lightLsunPc3 = 0;
  for (const s of spheroids) {
    const dx = pointKpc[0] - s.coreKpc[0], dy = pointKpc[1] - s.coreKpc[1], dz = pointKpc[2] - s.coreKpc[2];
    const r = det.hypot(dx, dy);
    const mBulge = Math.max(0.03, det.hypot(r, dz / s.qBulge));
    const rhoBulge = ((s.bulgeMassMsun * s.aBulgeKpc) / (2 * Math.PI * s.qBulge * mBulge * det.whole((mBulge + s.aBulgeKpc), 3))) * 1e-9;
    const rHalo = Math.max(0.2, det.hypot(r, dz / 0.75));
    const rhoHalo = ((s.haloMassMsun * s.aHaloKpc) / (2 * Math.PI * 0.75 * rHalo * det.whole((rHalo + s.aHaloKpc), 3))) * 1e-9;
    const m = rhoBulge + rhoHalo;
    massMsunPc3 += m;
    lightLsunPc3 += m / s.oldMl;
  }
  return { massMsunPc3, lightLsunPc3 };
}

export function stellarCell(laws: GalaxyLaws, moment: Moment, atPc: Vec3, cellPc: number, divide = true): Answer<StellarDensity> {
  if (!(cellPc > 0 && Number.isFinite(det.whole(cellPc, 3))) || !atPc.every(Number.isFinite)) {
    return failed({ kind: 'outside-law', law: 'star-tree', says: 'Give finite coordinates and a positive cell width in parsecs.' });
  }
  let starsPerPc3 = 0, massSunPc3 = 0, lightLsunRPc3 = 0, oldMassSunPc3 = 0, oldLightLsunRPc3 = 0;
  const grid = laws.meeting ? meetingGridAt(laws, moment) : null;
  const spheroids = grid ? meetingSpheroids(laws, moment) : null;
  for (const { pointKpc, share } of footprint(laws.record.shape, inKiloparsecs(atPc), cellPc / PC_PER_KPC, divide)) {
    if (grid && spheroids) {
      const carried = sampleMeetingMatter(grid, pointKpc);
      const discMass = carried.stellarColumnMsunPc2 / (grid.cellKpc * PC_PER_KPC);
      let discLight = 0, discOldMass = 0, discOldLight = 0;
      if (discMass > 0) {
        const origin = reading(starTreePopulationAt(laws, carried.canonicalOriginKpc, moment));
        if (!origin.ok) return origin;
        const ref = origin.value;
        const refMass = Math.max(1e-20, ref.stellarMassMsunPc3);
        const oldShare = ref.bands[3].massMsunPc3 / refMass;
        const lightPerMass = ref.lightLsunPc3 / refMass;
        const oldLightPerMass = ref.bands[3].massMsunPc3 > 0 ? ref.bands[3].lightLsunPc3 / ref.bands[3].massMsunPc3 : lightPerMass;
        discLight = discMass * lightPerMass;
        discOldMass = discMass * oldShare;
        discOldLight = discOldMass * oldLightPerMass;
      }
      const sph = spheroidOldDensity(spheroids, pointKpc);
      const totalMass = discMass + sph.massMsunPc3;
      starsPerPc3 += share * (totalMass * 2);
      massSunPc3 += share * totalMass;
      lightLsunRPc3 += share * (discLight + sph.lightLsunPc3);
      oldMassSunPc3 += share * (discOldMass + sph.massMsunPc3);
      oldLightLsunRPc3 += share * (discOldLight + sph.lightLsunPc3);
      continue;
    }
    const answer = reading(starTreePopulationAt(laws, pointKpc, moment));
    if (!answer.ok) return answer;
    const sample = answer.value;
    starsPerPc3 += share * sample.starsPerPc3;
    massSunPc3 += share * sample.stellarMassMsunPc3;
    lightLsunRPc3 += share * sample.lightLsunPc3;
    oldMassSunPc3 += share * sample.bands[3].massMsunPc3;
    oldLightLsunRPc3 += share * sample.bands[3].lightLsunPc3;
  }
  return succeeded({ starsPerPc3, massSunPc3, lightLsunRPc3, oldMassSunPc3, oldLightLsunRPc3 });
}
