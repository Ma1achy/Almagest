/**
 * Runs the first engine's mergers for our scenes once and keeps where their stars end: public/drawn/mergers.json and mergers.bin (first/whole/kept.ts).
 * node tools/drawn/run.mjs tools/drawn/keep-mergers.ts
 */
import { writeFileSync } from 'node:fs';
import { openedAs, pageAsk, presetOf } from '../../src/photometric/drawn/first/page';
import { runName, type KeptIndex } from '../../src/photometric/drawn/first/whole/kept';
import { CpuMergerStars } from '../../src/photometric/drawn/first/whole/merger-kernel';
import { describeMerger } from '../../src/photometric/drawn/first/whole/merger-sim';
import { ALL_SCENARIOS } from '../../src/photometric/presets';
import { ensureParamDefaults } from '../../src/session/defaults';
import type { ObsState } from '../../src/photometric/types';

const index: KeptIndex = {}, all: number[] = [];
for (const s of ALL_SCENARIOS) { if (presetOf(s.id) === undefined) continue; const { P } = pageAsk(ensureParamDefaults(structuredClone(s.params)), { redshiftZ: 0, ...s.obsPatch, drawn: openedAs({ mode: 'ink' }, s.id) } as ObsState)!; if (!P.merger || index[runName(P)]) continue;
  const run = new CpuMergerStars(describeMerger(P)); run.run(); const ends = [run.chosen, run.horizon]; let far = 0; for (const e of ends) for (let i = 0; i < e.length; i++) if (i % 4 < 3) far = Math.max(far, Math.abs(e[i]!)); const step = far / 32767;
  index[runName(P)] = { at: all.length, stars: run.n, step }; for (const e of ends) for (let i = 0; i < e.length; i++) if (i % 4 < 3) all.push(Math.round(e[i]! / step)); console.log(s.id, runName(P), run.n, 'stars, a step of', step.toPrecision(2)); }
writeFileSync('public/drawn/mergers.json', JSON.stringify(index) + '\n'); writeFileSync('public/drawn/mergers.bin', new Uint8Array(Int16Array.from(all).buffer)); console.log(all.length * 2, 'bytes');
