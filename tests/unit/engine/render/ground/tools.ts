import type { GroundCounts } from './counts';
import type { GroundDebugView, GroundWorldRecord } from './records';

export interface GroundViewSpec {
  readonly id: string;
  readonly mode: GroundDebugView;
  readonly label: string;
  readonly sentence: string;
  readonly scale: string;
}

export const GROUND_DEBUG_VIEWS: readonly GroundViewSpec[] = [
  { id: 'ground-steps', mode: 'steps', label: 'Ground ray steps', sentence: 'Count per-pixel surface ray steps after cone start.', scale: 'Blue 0 to red 36 steps/ray' },
  { id: 'ground-cone', mode: 'cone', label: 'Cone start distance', sentence: 'Show the 8x8 tile cone-start entry distance along each ray.', scale: 'Blue near to red far (fraction of ray span)' },
  { id: 'ground-normal', mode: 'normal', label: 'Ground surface normal', sentence: 'Show the true shaded surface normal including strata and stones.', scale: 'XYZ mapped from -1..1 to RGB' },
  { id: 'ground-cover', mode: 'cover', label: 'Ground cover shares', sentence: 'Show rock, snow, and wetness shares evaluated at each pixel.', scale: 'Red rock, green snow, blue wetness' },
  { id: 'ground-slope', mode: 'slope', label: 'Ground slope', sentence: 'Show surface tangent slope magnitude driving scree and cliff face selection.', scale: 'Blue flat to red slope 1.5' },
  { id: 'ground-shadow', mode: 'shadow', label: 'Ground shadow and AO', sentence: 'Show direct sunlight visibility, sky openness, and stone foot occlusion.', scale: 'Red sun visibility, green sky AO, blue contact AO' },
  { id: 'ground-stones', mode: 'stones', label: 'Ground stones and banks', sentence: 'Highlight raymarched close stones versus far analytic stone coverage.', scale: 'Amber solid stone hits; RGB fine bank, far share, crevice AO' },
];

export function groundViewMode(viewId: string): GroundDebugView {
  const found = GROUND_DEBUG_VIEWS.find(v => v.id === viewId);
  return found ? found.mode : 'full';
}

export function groundWhyLines(world: GroundWorldRecord, counts?: GroundCounts): readonly string[] {
  const lines = [
    `Ground seed ${world.seed}, radius ${world.radiusM > 0 ? `${(world.radiusM / 1000).toFixed(1)} km` : 'local'}, gravity ${world.gravityMS2.toFixed(2)} m/s^2`,
    `Relief bounds ${world.globalLowM.toFixed(1)}..${world.globalHighM.toFixed(1)} m, max slope ${world.maxSteep.toFixed(2)}`,
    `Rock beds ${world.rock.bedThickM.toFixed(2)} m, overhang ${world.rock.overhangMaxM.toFixed(2)} m, columns ${world.rock.columnSpanM.toFixed(2)} m`,
    `Cover snow ${(world.cover.snowCover * 100).toFixed(0)}%, ice ${(world.cover.iceShare * 100).toFixed(0)}%, dune ${(world.cover.duneShare * 100).toFixed(0)}%, lava ${world.cover.lavaTempK.toFixed(0)} K`,
    `Stones density ${(world.stones.density * 100).toFixed(0)}%, median ${world.stones.midSizeM.toFixed(3)} m, roundness ${world.stones.roundness.toFixed(2)}`,
  ];
  if (counts) {
    lines.push(
      `Trace ${counts.meanSteps.toFixed(1)} mean steps/ray (p50 ${counts.p50Steps}, p95 ${counts.p95Steps}, cone ${counts.meanConeSteps.toFixed(1)}, shadow ${counts.meanShadowSteps.toFixed(1)}), ${counts.stoneHits} stone hits / ${counts.hitRays} surface hits`,
    );
  }
  return lines;
}

export interface GroundDoctorStatus {
  readonly of: 'ground';
  readonly state: 'healthy' | 'late' | 'broken';
  readonly says: string;
  readonly next: string;
}

export function groundDoctorCheck(counts: GroundCounts | null, maxMeanSteps = 32): GroundDoctorStatus {
  if (!counts || counts.totalRays === 0) {
    return { of: 'ground', state: 'late', says: 'No ground frame traced yet.', next: 'Move over a rocky body to trace ground pages.' };
  }
  if (counts.meanSteps > maxMeanSteps) {
    return {
      of: 'ground',
      state: 'broken',
      says: `Ground trace averaged ${counts.meanSteps.toFixed(1)} steps/ray (budget ${maxMeanSteps} steps/ray).`,
      next: 'Inspect ground-steps and ground-cone views to locate steep unaccelerated bounds.',
    };
  }
  return {
    of: 'ground',
    state: 'healthy',
    says: `Ground trace running at ${counts.meanSteps.toFixed(1)} mean steps/ray (p50 ${counts.p50Steps}, cone ${counts.meanConeSteps.toFixed(1)}, ${counts.stoneHits} stone hits).`,
    next: 'Use ground-steps or ground-stones views for per-pixel telemetry.',
  };
}
