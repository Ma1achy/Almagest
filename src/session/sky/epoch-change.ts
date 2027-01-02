import { mark } from '../../core/tape/start';
import type { WorkShelf } from '../../engine/run/memory/shelf';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { type Common } from '../../universe/common';
import { galaxiesOf } from '../../universe/census/causes';
import type { Address, GalaxyRecord } from '../../universe/interface';
import type { Seen } from '../../universe/sky';
import type { FirstSky } from '../../universe/sky/opening';
import { TODAY, type Now } from '../../universe/time/now';
import type { Pool } from '../../universe/web/pool';
import { reportRecord } from '../galaxy/records';
import { addressOf } from '../galaxy/address';
import { SkyEpoch } from './epoch';
import type { SkyFlow } from './flow';
import { skyMean } from './mean';
import { guestSeen, type Change, type Stage } from './stage';
import type { Result } from '../../core/result';

export interface EpochFactory {
  pool: Pool;
  obs: ObsState;
  flow: SkyFlow;
  seed: number;
  how: Common;
  build: string;
  causesKey: string;
  shelf?: WorkShelf;
  seenAt: (s: Seen, a: number) => Seen;
  markDirty: () => void;
  onTrouble: (why: string) => void;
  requested: () => Now;
  keptAnswer: <T extends object>(key: unknown, make: () => Promise<T>) => Promise<T>;
}

export function makeSkyEpoch(now: Now, ctx: EpochFactory): SkyEpoch {
  const epoch = new SkyEpoch(
    now, ctx.pool, ctx.obs, ctx.flow,
    now === TODAY ? undefined : s => ctx.seenAt(s, now.a),
    ctx.markDirty, ctx.onTrouble, ctx.requested, ctx.keptAnswer,
    async magnitude => {
      const row = now === TODAY && !galaxiesOf(ctx.how) ? skyMean(ctx.seed, magnitude) : undefined;
      const mean = row ?? await ctx.keptAnswer(['mean', now.eta, magnitude], () => ctx.pool.to(0).mean({ magnitude }));
      mark('sky mean');
      return mean;
    },
  );
  if (ctx.build && ctx.shelf) epoch.survey.keepFirst(ctx.shelf, ctx.build + ctx.causesKey, ctx.seed);
  return epoch;
}

export interface EpochChangeContext {
  now: Now;
  change: Change;
  origin: string;
  kept: Map<string, Stage>;
  stage: Stage;
  params: ProceduralGalaxyParams;
  survey: SkyEpoch['survey'];
  pool: Pool;
  shipped?: (pool: Pool) => Promise<FirstSky | undefined>;
  askRecord: (galaxy: Address, eta: number) => Promise<Result<GalaxyRecord, Parameters<typeof reportRecord>[0]>>;
  fromRecord: (r: GalaxyRecord) => Stage;
  isActive: () => boolean;
  requested: () => Now;
  onCancel: () => void;
  onTrouble: (why: string) => void;
  markDirty: () => void;
}

export function runEpochChange(ctx: EpochChangeContext): void {
  const { now, change } = ctx;
  const keys = [...new Set([ctx.origin, ...ctx.kept.keys()])];
  Promise.all(keys.map(key => ctx.askRecord(addressOf(key), now.eta))).then(answers => {
    if (!ctx.isActive()) return;
    if (ctx.requested() !== now) {
      change.sky.close();
      ctx.onCancel();
      ctx.markDirty();
      return;
    }
    const records: GalaxyRecord[] = [];
    for (const answer of answers) {
      if (!answer.ok) { change.failed = true; ctx.onTrouble(reportRecord(answer.error)); ctx.markDirty(); return; }
      records.push(answer.value);
    }
    for (const [i, key] of keys.entries()) {
      const old = ctx.kept.get(key);
      if (old) change.kept.set(key, { ...old, place: records[i]!.place });
    }
    const record = records[0]!;
    if (ctx.stage.own) {
      const params = structuredClone(ctx.params);
      change.stage = { ...ctx.stage, record: ctx.stage.record ? record : undefined, place: record.place, params, seen: guestSeen(ctx.stage.key, params) };
      change.kept.set(change.stage.key, change.stage);
    } else change.stage = ctx.fromRecord(record);
    change.sky.survey.inherit(ctx.survey);
    change.sky.begin(change.stage.place, now === TODAY ? ctx.shipped?.(ctx.pool) : null);
    ctx.markDirty();
  }).catch((e: unknown) => {
    if (!ctx.isActive()) return;
    change.failed = true;
    if (ctx.requested() === now) ctx.onTrouble(e instanceof Error ? e.message : String(e));
    ctx.markDirty();
  });
}
