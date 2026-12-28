import { isDisplaced, RING_LAST_MYR, RING_MYR } from '../../makers/cosmos/galaxy/scene/displaced';
import { GROUP_MYR, isGroup } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { GROUP_LAST_MYR } from '../../makers/cosmos/galaxy/sim/group';
import { isDynamicalMergerEnabled, MERGER_DEFAULT_MTIME } from '../../makers/cosmos/galaxy/sim/merger/sim';
import { myrAt, stageAt, stageStart, STAGE_SECONDS } from '../../makers/cosmos/galaxy/sim/merger/time';
import { SPAN } from '../../kinds/cosmos/early-universe/web/flight';
import { AGES } from '../../kinds/cosmos/early-universe/gas/young/view';
import { moment, seconds, steps, YEAR_S, type Moment } from '../../universe/time/clock';
import { defaultCosmology } from '../../core/physics/cosmology';
import type { UniverseClock } from '../../universe/time/clock';
import type { GalaxyScenarioSpec } from '../../makers/cosmos/galaxy/presets/index';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';

interface Timeline {
  readonly clock: UniverseClock;
  readonly params: ProceduralGalaxyParams;
  readonly obs: ObsState;
  readonly activeScenario: GalaxyScenarioSpec;
  timelinePlaying: boolean;
  markScrubDirty(): void;
  markModelDirty(): void;
  markDirty(): void;
}

// source: RendererSession playback at 2.1 merger stages per second.
export const TIMELINE_RATE = 2.1 * STAGE_SECONDS;
const MYR_S = 1e6 * YEAR_S, GYR_S = 1000 * MYR_S;
type Setting = 'mTime' | 'groupTimeMyr' | 'encounterMyr' | 'webMoment' | 'webAge';

const startGyr = (s: Timeline) => s.obs.began ?? defaultCosmology().ageGyr(0);
export function timeOf(s: Timeline, key: Setting, value: number): Moment {
  const p = s.activeScenario.params;
  switch (key) {
    case 'mTime': return stageStart(0n, p.mTime ?? MERGER_DEFAULT_MTIME) + steps(value * STAGE_SECONDS);
    case 'groupTimeMyr': return steps((value - (p.groupTimeMyr ?? GROUP_MYR)) * MYR_S);
    case 'encounterMyr': return steps((value - (p.encounterMyr ?? RING_MYR)) * MYR_S);
    case 'webAge': return steps((value - startGyr(s)) * GYR_S);
    case 'webMoment': return steps(value);
  }
}

export function seekScene(s: Timeline, key: Setting, value: number) {
  const t = moment(timeOf(s, key, value));
  s.timelinePlaying = false;
  if (key === 'webMoment') delete s.obs.webGone;
  s.clock.now = t;
  syncScene(s);
}

export function syncScene(s: Timeline) {
  const { params: p, obs, clock: { now } } = s, initial = s.activeScenario.params;
  if (obs.web === 'flight' && obs.webGone === undefined) obs.webMoment = Math.max(SPAN[0], Math.min(SPAN[1], seconds(now)));
  if (obs.web === 'one-galaxy') obs.webAge = Math.max(AGES[0]!, Math.min(AGES.at(-1)!, startGyr(s) + seconds(now) / GYR_S));

  const before = p.mTime, group = p.groupTimeMyr, ring = p.encounterMyr, stellar = p.stellarTimeMyr;
  if (!obs.universeAt) {
    if (isGroup(p)) p.groupTimeMyr = myrAt(now, initial.groupTimeMyr ?? GROUP_MYR, GROUP_LAST_MYR);
    if (isDisplaced(p) && p.collisionalRing) p.encounterMyr = myrAt(now, initial.encounterMyr ?? RING_MYR, RING_LAST_MYR);
    if (isDynamicalMergerEnabled(p) || obs.enableLensing && obs.lensMode === 'quasar_cross') {
      p.mTime = stageAt(now, timeOf(s, 'mTime', 0));
    }
    // source: merger-time.ts, the same thousandth of a Myr as the group and ring.
    const elapsedMyr = Number((seconds(now) / MYR_S).toFixed(3));
    if (!elapsedMyr && initial.stellarTimeMyr === undefined) delete p.stellarTimeMyr;
    else p.stellarTimeMyr = (initial.stellarTimeMyr ?? 0) + elapsedMyr;
  }
  if (stellar !== p.stellarTimeMyr || before !== p.mTime || group !== p.groupTimeMyr || ring !== p.encounterMyr) {
    if (s.timelinePlaying) s.markScrubDirty();
    else s.markModelDirty();
  } else s.markDirty();
}
