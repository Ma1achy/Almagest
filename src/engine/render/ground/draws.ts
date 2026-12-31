import type { AnswerFault } from '../../../universe/address/faces';
import type { FlatRows } from '../debug-picture/rows';
import type { LitGround } from '../matter/surface/sunlight';
import { EDGES_AT, FACET_WORDS, FACETS, HEADER, NODE_WORDS, RELIEF_AT, ROCK_AT, ROCK_WORDS, SOILS_AT, SOIL_NODES, SOIL_WORDS, allCovered } from '../matter/surface/soil';
import { FAMILIES } from '../../simulate/matter/families';
import type { GroundStage } from './stages';

export type GroundProgram =
  | { stage: 'relief' | 'stones' | 'soil' | 'triangles'; family: string; law?: undefined }
  | { stage: 'law'; family?: undefined; law: NonNullable<LitGround['batch']['law']> }
  | { stage: Exclude<GroundStage, 'relief' | 'stones'>; family?: undefined; law?: undefined };

export function programName({ stage, family, law }: GroundProgram) {
  if (law) return 'Ground law ' + law.id + ' ' + law.radiusM;
  const name = stage === 'soil' || stage === 'triangles' ? stage + ' shading' : stage;
  return 'Ground ' + name + (family ? ' ' + family : '');
}

export interface PageRun { firstPage: number; pages: number; vertices: number }
export type GroundDraws<T> = { geometry: Map<T, PageRun[]>; shading: Map<T, PageRun[]>; far: PageRun[]; laid?: T; triangles: T[] };

function append(runs: PageRun[], slot: number, vertices: number) {
  const last = runs.at(-1);
  if (last && last.firstPage + last.pages === slot && last.vertices === vertices) last.pages++;
  else runs.push({ firstPage: slot, pages: 1, vertices });
}

function add<T>(draws: Map<T, PageRun[]>, pipeline: T, slot: number, vertices: number) {
  let runs = draws.get(pipeline);
  if (!runs) draws.set(pipeline, runs = []);
  append(runs, slot, vertices);
}

export function groundDraws<T>(soil: FlatRows, groups: readonly LitGround[], triangles: ReadonlySet<string>,
  request: (program: GroundProgram) => T | 'coming' | undefined, tell: (fault: AnswerFault) => void): GroundDraws<T> {
  const draws: GroundDraws<T> = { geometry: new Map(), shading: new Map(), far: [], triangles: [] };
  const requested = new Map<string, T | 'coming' | undefined>();
  function asked(program: GroundProgram) {
    const name = programName(program);
    if (!requested.has(name)) requested.set(name, request(program));
    return requested.get(name);
  }
  function need(program: GroundProgram) {
    const found = asked(program);
    return found === 'coming' ? undefined : found;
  }
  // source: each far pixel is laid flat first and shaded once, however many pages lie over each other while finer ones arrive
  const laid = groups.length ? need({ stage: 'flat' }) : undefined;
  for (const { rows, batch, solids, sky } of groups) {
    const { firstPage, pages, vertices, names } = batch;
    // source: one visibility bit per sun in GroundGeometry.identity.w
    if (sky.lamps.length > Uint32Array.BYTES_PER_ELEMENT * 8) {
      tell({ kind: 'outside-law', law: 'ground shadows', says: 'Drawing far triangles. Ground shadows need one bit per sun and have 32.' });
      draws.far.push(batch);
      continue;
    }
    const families = rows.map(row => row && FAMILIES[row.family]!.id);
    for (let slot = firstPage; slot < firstPage + pages; slot++) {
      const start = slot * SOIL_WORDS;
      if (allCovered(soil.words[start + EDGES_AT]!)) { append(draws.far, slot, vertices); continue; }
      const nodes = start + HEADER + FACETS * FACET_WORDS;
      const solid = solids?.get(slot);
      const active = new Set<string>();
      const present = soil.words[start + SOILS_AT]!;
      families.forEach((family, j) => { if (family && present >>> j & 1) active.add(family); });
      let rubble = false;
      for (let i = 0; i < SOIL_NODES; i++) {
        const at = nodes + i * NODE_WORDS;
        for (let j = 0; j < names.length; j++) {
          const family = families[j];
          if (family && soil.floats[at + j]! > 0) active.add(family);
        }
        const pebbles = families[names.length];
        if (soil.floats[at + 10]! > 0) {
          if (pebbles) active.add(pebbles);
          rubble ||= soil.floats[at + 11] === 0;
        }
      }
      const stones = rubble && soil.floats[start + ROCK_AT + ROCK_WORDS - 2]! > 0;
      const geometry = [], shading = [];
      // the law of a place says of every pixel what its soils can only say of a texel; far ground stands until it comes
      const lawful = batch.law && active.size && !(batch.law.painted && !soil.words[start + RELIEF_AT]);
      const whole = lawful ? asked({ stage: 'law', law: batch.law! }) : undefined;
      if (whole === 'coming' || batch.law?.painted && !lawful) { append(draws.far, slot, vertices); continue; }
      for (const family of active) {
        geometry.push(need({ stage: stones ? 'stones' : 'relief', family }));
        if (!whole) shading.push(need({ stage: 'soil', family }));
      }
      if (solid) geometry.push(need({ stage: solid }));
      if (!active.size || geometry.includes(undefined) || shading.includes(undefined)) {
        append(draws.far, slot, vertices);
        continue;
      }
      for (const pipeline of geometry) add(draws.geometry, pipeline!, slot, vertices);
      for (const pipeline of whole ? [whole] : shading) add(draws.shading, pipeline!, slot, vertices);
    }
  }
  if (laid && draws.far.length) { draws.geometry.set(laid, draws.far); draws.laid = laid; }
  else draws.far = [];
  const pipes = [...triangles].map(family => need({ stage: 'triangles', family }));
  if (!pipes.includes(undefined)) for (const pipe of pipes) draws.triangles.push(pipe!);
  return draws;
}
