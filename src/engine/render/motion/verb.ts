import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { seconds, type Moment } from '../../../universe/time/clock';
import {
  buildMotionScenario,
  measureMotionScenario,
  motionFaultText,
  motionSwitchesFromFlags,
  parseScenarioName,
  PROOF_SCENARIOS,
  type MotionScenarioName,
  type ScenarioMeasurement,
  type ScenarioOptions,
} from './bench';

export interface MotionVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string | boolean>>;
  readonly seed: number;
  readonly moment: Moment;
}

export type MotionVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

function numericFlag(flags: Readonly<Record<string, string | boolean>>, name: string, fallback: number, min: number, max: number): number {
  const raw = flags[name];
  if (raw === undefined || typeof raw === 'boolean') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function measuredOrFail(name: MotionScenarioName, opts: ScenarioOptions): Result<ScenarioMeasurement, MotionVerbFault> {
  const measured = measureMotionScenario(name, opts);
  return measured.ok
    ? measured
    : failed({ kind: 'outside-law', law: measured.error.kind, says: motionFaultText(measured.error) });
}

export async function answerMotionVerb(ask: MotionVerbAsk): Promise<Result<unknown, MotionVerbFault>> {
  const [action, target] = ask.args;
  const width = Math.round(numericFlag(ask.flags, 'width', 160, 32, 1280));
  const height = Math.round(numericFlag(ask.flags, 'height', 96, 32, 720));
  const shutterS = numericFlag(ask.flags, 'shutter-s', 1 / 30, 1 / 240, 0.25);
  const switches = motionSwitchesFromFlags(ask.flags);
  const opts: ScenarioOptions = { seed: ask.seed, moment: ask.moment, width, height, shutterS, switches };

  if (action === 'proof') {
    if (target) {
      const parsed = parseScenarioName(target);
      if (!parsed.ok) return parsed;
      return measuredOrFail(parsed.value, opts);
    }
    const results: ScenarioMeasurement[] = [];
    for (const name of PROOF_SCENARIOS) {
      const measured = measuredOrFail(name, opts);
      if (!measured.ok) return measured;
      results.push(measured.value);
    }
    return succeeded({
      momentS: seconds(ask.moment),
      shutterS,
      allDeterministic: results.every(r => r.deterministic),
      worstMotionErrorPx: Math.max(...results.map(r => r.maxMotionErrorPx)),
      scenarios: results,
    });
  }

  const parsed = parseScenarioName(target);
  if (!parsed.ok) return parsed;

  if (action === 'why' || action === 'vectors') {
    const measured = measuredOrFail(parsed.value, opts);
    if (!measured.ok) return measured;
    const m = measured.value;
    if (action === 'vectors') {
      return succeeded({
        scenario: m.scenario,
        momentS: m.momentS,
        shutterS: m.shutterS,
        maxMotionErrorPx: m.maxMotionErrorPx,
        meanMotionErrorPx: m.meanMotionErrorPx,
        vectors: m.vectors,
      });
    }
    return succeeded({
      scenario: m.scenario,
      momentS: m.momentS,
      shutterS: m.shutterS,
      deterministic: m.deterministic,
      maxMotionErrorPx: m.maxMotionErrorPx,
      workCounts: m.counts,
      lodLevels: m.lodLevels,
      reasons: m.reasons,
    });
  }

  if (action === 'particles') {
    const built = buildMotionScenario(parsed.value, opts);
    return succeeded({
      scenario: built.name,
      momentS: seconds(built.moment),
      sourceCount: built.particleSources.length,
      sources: built.particleSources.map(s => ({
        address: s.address,
        designId: s.designId,
        peakRatePerS: s.peakRatePerS,
        originM: s.originM,
        durationS: s.durationS,
      })),
    });
  }

  return failed({ kind: 'usage', say: 'Use motion proof [SCENARIO], motion why [SCENARIO], motion vectors [SCENARIO], or motion particles [SCENARIO].' });
}
