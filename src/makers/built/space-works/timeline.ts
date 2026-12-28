import type { Moment } from '../../../universe/time/clock';
import type { SpaceWorkRecord } from './design/parts';
import {
  evaluateWorkLifecycleAt,
  orbitalDecayLifetimeYears,
  workDurabilityScales,
  type WorkLifecycleStage,
} from './lifecycle';
import { clampRatio, momentAfterYears, type Metres, type Ratio, type Years } from './units';

export interface WorkTimelineEvent {
  readonly moment: Moment;
  readonly offsetYears: Years;
  readonly stage: WorkLifecycleStage;
  readonly label: string;
  readonly reason: string;
  readonly builtShare: Ratio;
  readonly intactShare: Ratio;
  readonly altitudeM: Metres;
}

export function workTimeline(work: SpaceWorkRecord): readonly WorkTimelineEvent[] {
  const events: WorkTimelineEvent[] = [];
  const orderedParts = [...work.parts].sort((a, b) => a.addedAtYears - b.addedAtYears || a.installedOrder - b.installedOrder);

  events.push({
    moment: work.foundedMoment,
    offsetYears: 0,
    stage: 'building',
    label: 'First piece laid',
    reason: `spine frame placed in ${work.placement.orbitUse} orbit around ${work.placement.hostBodyId}`,
    builtShare: 0.05,
    intactShare: 1,
    altitudeM: work.placement.altitudeM,
  });

  for (const part of orderedParts) {
    if (part.addedAtYears > 0.01 && part.addedAtYears < work.buildDurationYears) {
      const m = momentAfterYears(work.foundedMoment, part.addedAtYears);
      events.push({
        moment: m,
        offsetYears: part.addedAtYears,
        stage: 'building',
        label: `Added ${part.label}`,
        reason: part.reason,
        builtShare: clampRatio(part.addedAtYears / Math.max(0.01, work.buildDurationYears)),
        intactShare: 1,
        altitudeM: work.placement.altitudeM,
      });
    }
  }

  const completedMoment = momentAfterYears(work.foundedMoment, work.buildDurationYears);
  events.push({
    moment: completedMoment,
    offsetYears: work.buildDurationYears,
    stage: 'kept',
    label: 'Commissioned whole',
    reason: `all ${work.parts.length} parts balanced at ${Math.round(work.powerGeneratedW / 1000)} kW`,
    builtShare: 1,
    intactShare: 1,
    altitudeM: work.placement.altitudeM,
  });

  const unkeptStartYears = work.abandonedAfterYears ?? work.buildDurationYears + work.designLifeYears * 4;
  const hipotheticWork: SpaceWorkRecord =
    work.abandonedAfterYears !== undefined
      ? work
      : { ...work, keptByPeople: false, abandonedAfterYears: unkeptStartYears };

  const scales = workDurabilityScales(hipotheticWork);
  const decayYears = orbitalDecayLifetimeYears(hipotheticWork);
  const postOffsets = [
    { deltaYr: 0.01, title: work.abandonedAfterYears !== undefined ? 'Left unkept' : 'If left unkept after service' },
    { deltaYr: scales.sealHalfLifeYears * 2.5, title: 'Seals lose pressure' },
    { deltaYr: scales.powerDecayYears * 3.2, title: 'Radiators go cold' },
    { deltaYr: scales.breakupOnsetYears * 1.15, title: 'Joints part into drifting wreck' },
  ];

  for (const step of postOffsets) {
    if (step.deltaYr >= decayYears) continue;
    const totalYr = unkeptStartYears + step.deltaYr;
    const m = momentAfterYears(work.foundedMoment, totalYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: totalYr,
      stage: snap.stage,
      label: step.title,
      reason: snap.why,
      builtShare: snap.builtShare,
      intactShare: snap.intactShare,
      altitudeM: snap.currentAltitudeM,
    });
  }

  if (decayYears < 1e8) {
    const fallYr = unkeptStartYears + decayYears + 0.01;
    const m = momentAfterYears(work.foundedMoment, fallYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: fallYr,
      stage: 'fallen',
      label: 'Orbital fall',
      reason: snap.why,
      builtShare: 1,
      intactShare: 0,
      altitudeM: 0,
    });
  } else {
    const ruinYr = unkeptStartYears + Math.max(1e6, scales.breakupOnsetYears * 4);
    const m = momentAfterYears(work.foundedMoment, ruinYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: ruinYr,
      stage: snap.stage,
      label: 'Million-year vacuum ruin',
      reason: snap.why,
      builtShare: snap.builtShare,
      intactShare: snap.intactShare,
      altitudeM: snap.currentAltitudeM,
    });
  }

  return events.sort((a, b) => a.offsetYears - b.offsetYears);
}
