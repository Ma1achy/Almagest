import { attempt, failed, type Result } from '../../../core/result';
import {
  build as buildAlienThing,
  weigh as weighAlienThing,
  wrong as wrongAlienThing,
  type Ask as AlienBuildAsk,
  type Thing as AlienThingRecord,
} from '../../life/alien/machines/thing';
import { aboutScene, madeHere, placesOf, shapesOf, turnsOf, type About, type Line, type Placed, type Shape, type Turning } from '../made/core';
import type { SpaceDesignBase } from './design/bases';
import { asNumber, asRecord, asString, readBodyPath } from './design/body-path';
import type { SpaceWorkFault } from './faults';

const BASE_KIND_TO_SCENE: Readonly<Record<string, string>> = {
  moonbase: 'base pole',
  seabase: 'base sea',
  drum: 'base city',
  ring: 'base ring',
  pair: 'base pair',
  raft: 'base raft',
  bag: 'base bag',
  vault: 'base vault',
  cycler: 'base cycler',
  wheel: 'base wheel',
};

const STATION_PEOPLE_TO_KIN_SCENE: Readonly<Record<string, string>> = {
  'cold-spinner': 'base kin who=cold',
  'water-ring': 'base kin who=water',
  'wing-folk': 'base kin who=wing',
};

export function madeCoreAskForBase(design: SpaceDesignBase): Line | undefined {
  const rootId = design.recipe?.base.slice(design.recipe.base.indexOf(':') + 1) ?? design.id;
  if (design.sourceGroup === 'base') {
    const kind = asString(readBodyPath(design.body, 'kind'), 'station');
    const people = asString(readBodyPath(design.body, 'people'), design.peopleId);
    if (kind === 'station') {
      const kinScene = STATION_PEOPLE_TO_KIN_SCENE[people];
      if (kinScene) return kinScene;
      if (design.recipe?.numbers) {
        const need = asRecord(design.body.need);
        const craft = asRecord(design.body.craft);
        const crew = Math.max(1, Math.round(asNumber(need.crew, 7)));
        const each = Math.round(asNumber(need.each, 5500));
        const work = Math.round(asNumber(need.work, 36000));
        const piece = asNumber(craft.piece, 4.4).toFixed(2);
        const cooler = Math.round(asNumber(craft.trad, 277));
        return `base station seed=${design.seed} crew=${crew} each=${each} work=${work} piece=${piece} cooler=${cooler} loose=1`;
      }
      return 'base station';
    }
    return BASE_KIND_TO_SCENE[kind];
  }
  if (design.sourceGroup === 'green') {
    const flightPath = asString(readBodyPath(design.body, 'flightPath'), 'green/rocket.txt');
    return `green lineup flight=${flightPath} fine=6.0`;
  }
  if (design.sourceGroup === 'little') {
    return 'little orb id=here';
  }
  if (design.sourceGroup === 'base-kind') {
    const whole = readBodyPath(design.body, 'whole');
    if (typeof whole === 'string') return `base ${whole}`;
    return `base row ids=${rootId}`;
  }
  if (design.sourceGroup === 'craft') {
    const tweaks: string[] = [];
    if (design.recipe?.numbers) {
      for (const [path, num] of Object.entries(design.recipe.numbers)) {
        if (typeof num === 'number') tweaks.push(`set.${path}=${Number(num.toPrecision(5))}`);
      }
    }
    const suffix = tweaks.length > 0 ? ` ${tweaks.join(' ')}` : '';
    return `craft over id=${rootId}${suffix}`;
  }
  if (design.sourceGroup === 'instrument') {
    if (design.recipe?.blended) {
      const share = Number(design.recipe.blended.share.toFixed(3));
      return `instruments one id=${rootId} with=${design.recipe.blended.with.slice(design.recipe.blended.with.indexOf(':') + 1)} mix=${share} men=0 see=0.2`;
    }
    if (design.recipe?.numbers || design.author === 'grown') {
      return `instruments one id=${rootId} kin=${Math.abs(design.seed) % 100000} drift=0.25 men=0 see=0.2`;
    }
    return `instruments one id=${rootId} men=0 see=0.2`;
  }
  return undefined;
}

export interface MadeCoreGeometrySummary {
  readonly line: Line;
  readonly about: About;
  readonly shapes: readonly Shape[];
  readonly places: readonly Placed[];
  readonly turns: readonly Turning[];
  readonly totalTriangles: number;
  readonly spanM: number;
}

export function askMadeCoreShapes(line: Line): Result<MadeCoreGeometrySummary, SpaceWorkFault> {
  if (!madeHere()) {
    return failed({ kind: 'made-core-fault', line, reason: 'made.wasm is not loaded in this thread yet' });
  }
  return attempt(
    () => {
      const about = aboutScene(line);
      const shapes = shapesOf(line);
      const places = placesOf(line);
      const turns = turnsOf(line);
      let totalTriangles = 0;
      let maxCoord = 0;
      for (const place of places) {
        const sh = shapes[place.shape];
        if (sh) totalTriangles += sh.triangles;
        const dist = Math.hypot(place.at[0], place.at[1], place.at[2]);
        if (dist > maxCoord) maxCoord = dist;
      }
      for (const sh of shapes) {
        const span = Math.hypot(sh.high[0] - sh.low[0], sh.high[1] - sh.low[1], sh.high[2] - sh.low[2]);
        if (span > maxCoord) maxCoord = span;
      }
      return {
        line,
        about,
        shapes,
        places,
        turns,
        totalTriangles,
        spanM: maxCoord,
      };
    },
    thrown => ({
      kind: 'made-core-fault' as const,
      line,
      reason: thrown instanceof Error ? thrown.message : String(thrown),
    }),
  );
}

export interface AlienMachineBuildSummary {
  readonly id: string;
  readonly pieceCount: number;
  readonly massKg: number;
  readonly spanM: number;
  readonly state: NonNullable<AlienBuildAsk['state']>;
  readonly issues: readonly string[];
}

function isAlienThingRecord(value: unknown): value is AlienThingRecord {
  if (!value || typeof value !== 'object') return false;
  return (
    'v' in value &&
    value.v === 1 &&
    'id' in value &&
    typeof value.id === 'string' &&
    'people' in value &&
    typeof value.people === 'string' &&
    'level' in value &&
    typeof value.level === 'number' &&
    'parts' in value &&
    Boolean(value.parts) &&
    typeof value.parts === 'object' &&
    'vars' in value &&
    Boolean(value.vars) &&
    typeof value.vars === 'object'
  );
}

export function askAlienMachineBuild(
  design: SpaceDesignBase,
  clockSeconds = 0,
  yearsSinceLeft = 0,
  state: NonNullable<AlienBuildAsk['state']> = 'new',
): Result<AlienMachineBuildSummary, SpaceWorkFault> {
  if (design.sourceGroup !== 'alien-machine') {
    return failed({
      kind: 'unlike-families',
      first: design.id,
      second: 'alien-machine',
    });
  }
  const record: unknown = structuredClone(design.body);
  if (!isAlienThingRecord(record)) {
    return failed({
      kind: 'made-core-fault',
      line: `alien-machine:${design.id}`,
      reason: 'alien machine body lacks required Thing fields',
    });
  }
  return attempt(
    () => {
      const ask: AlienBuildAsk = {
        t: clockSeconds,
        seed: design.seed,
        years: yearsSinceLeft,
        state,
        fine: 0.4,
      };
      const pieces = buildAlienThing(record, ask);
      const weighed = weighAlienThing(record, ask);
      const issues = wrongAlienThing(record);
      const spanM = Math.hypot(
        weighed.box.hi[0] - weighed.box.lo[0],
        weighed.box.hi[1] - weighed.box.lo[1],
        weighed.box.hi[2] - weighed.box.lo[2],
      );
      return {
        id: design.id,
        pieceCount: pieces.length,
        massKg: weighed.kg,
        spanM,
        state,
        issues,
      };
    },
    thrown => ({
      kind: 'made-core-fault' as const,
      line: `alien-machine:${design.id}`,
      reason: thrown instanceof Error ? thrown.message : String(thrown),
    }),
  );
}
