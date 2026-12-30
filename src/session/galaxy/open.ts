import { succeeded, type Result } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import { mark } from '../../core/tape/start';
import type { WorkShelf } from '../../engine/run/memory/shelf';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { drawnSeed } from '../../universe/address';
import type { Address, GalaxyRecord } from '../../universe/interface';
import { keyOf } from '../../universe/sky';
import type { Now } from '../../universe/time/now';
import type { Pool } from '../../universe/web/pool';
import type { GalaxyChanges } from './changes';
import { reportRecord } from './records';
import { firstGalaxy, type Start, type StartFault } from './start';
import { guestSeen, stageOfRecord, type Stage } from '../sky/stage';
import { PLAIN } from '../sky/motion';

export function openedStage(
  r: GalaxyRecord, origin: string, seed: number, at: string | undefined, start: Start | undefined,
  found: boolean, obsUniverseAt: string | undefined, hostParams: ProceduralGalaxyParams,
  galaxy: GalaxyChanges | undefined,
  freshScene: (() => void) | undefined, markModelDirty: () => void,
  fromRecord: (r: GalaxyRecord) => Stage, become: (params: ProceduralGalaxyParams, key: string) => void,
): Stage {
  const key = keyOf(r.address);
  if (start && found) {
    freshScene?.();
    become(fromRecord(r).params, origin);
  } else if (at && (obsUniverseAt !== origin || hostParams.seed !== drawnSeed(seed, r.address))) {
    become(fromRecord(r).params, origin);
  }
  const params = structuredClone(hostParams);
  let stage: Stage = at || start && found
    ? stageOfRecord(r, key, params)
    : { key, place: r.place, axes: PLAIN, params, own: true, seen: guestSeen(key, params) };
  if (at) {
    fromRecord(r);
    if (galaxy?.lay(hostParams, r.address)) {
      markModelDirty();
      stage = { ...stage, params: structuredClone(hostParams), own: true };
    }
  }
  return stage;
}

export class StartPicker {
  private starting?: { key: string; address: Promise<Result<Address, StartFault>> };

  startAt(
    start: Start, now: Now, pool: Pool, seed: number,
    buildKey: string, shelf: WorkShelf | undefined, stopped: () => boolean,
  ): Promise<Result<Address, StartFault>> {
    const key = `${now.eta}|${start}`;
    if (this.starting?.key !== key) {
      this.starting = {
        key,
        address: this.findStart(start, now, pool, seed, buildKey, shelf, stopped),
      };
    }
    return this.starting.address;
  }

  private async findStart(
    start: Start, now: Now, pool: Pool, seed: number,
    buildKey: string, shelf: WorkShelf | undefined, stopped: () => boolean,
  ): Promise<Result<Address, StartFault>> {
    const key = JSON.stringify([buildKey, seed, ['start', now.eta, start]]);
    const saved = buildKey && await shelf?.take(key) as Address | undefined;
    if (saved) return succeeded(saved);
    const result = await firstGalaxy(start, now, wish => pool.to(0).pick(wish), stopped);
    if (result.ok && buildKey) shelf?.give(key, result.value);
    return result;
  }

  async prepare(
    start: Start, now: Now, pool: Pool, seed: number,
    buildKey: string, shelf: WorkShelf | undefined,
    stopped: () => boolean, hasStage: () => boolean, canPrepare: () => boolean,
    askRecord: (galaxy: Address, eta: number) => Promise<Result<GalaxyRecord, Parameters<typeof reportRecord>[0]>>,
    fromRecord: (r: GalaxyRecord) => { params: ProceduralGalaxyParams },
    prefetch: ((params: ProceduralGalaxyParams) => void) | undefined,
    onTrouble: (why: string) => void,
  ): Promise<void> {
    mark('preview');
    const galaxy = await this.startAt(start, now, pool, seed, buildKey, shelf, stopped);
    mark('picked');
    if (stopped()) return;
    if (!galaxy.ok) { noteFault(galaxy.error.message); return; }
    const answer = await askRecord(galaxy.value, now.eta);
    mark('galaxy record');
    if (stopped() || hasStage() || !canPrepare()) return;
    if (!answer.ok) { onTrouble(reportRecord(answer.error)); return; }
    prefetch?.(fromRecord(answer.value).params);
  }
}
