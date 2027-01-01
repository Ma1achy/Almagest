import { expect, it } from 'vitest';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';
import map from '../../../../../src/engine/render/waters/surface/shore/map.wgsl?raw';
import noise from '../../../../../src/engine/render/waters/surface/shore/noise.wgsl?raw';
import surf from '../../../../../src/engine/render/waters/surface/shore/surf.wgsl?raw';
import { shoreWords } from '../../../../../src/engine/render/waters/part';
import { answer, seaCore } from '../../../../../src/makers/land/sea/core';
import { able, runNative } from '../../../helpers/native';

// source: coast/shots.rs strand, whose seed is 4; land_surf answers fourteen numbers a place
const NODES = 160, GIVEN = 29, TOLD = 14, SEED = 4, ACROSS = 80;

it.runIf(able)('lets the waves of a shore break on the chip as its maker does', async () => {
  await seaCore.soon();
  for (const seconds of [33.1, 700.3]) {
    const spots: number[] = [], told: number[] = [];
    const [land, solved] = seaCore.ask(core => {
      expect(core.land(0, NODES)).toBe(0);
      const land = answer(core), [, middleX, middleY, halfM, , , , , offX, offY] = land;
      core.land_map();
      const solved = answer(core), from = middleX! - 0.7 * halfM!, stepM = 1.4 * halfM! / ACROSS;
      for (let y = middleY! - 60; y <= middleY! + 60; y += 20) {
        core.land_surf(from - offX!, y - offY!, stepM, 0, ACROSS, seconds, 0.8);
        const row = answer(core);
        told.push(...row);
        for (let i = 0; i < ACROSS; i++) spots.push(from + stepM * i, y, row[TOLD * i + 4]!, 0);
      }
      return [land, solved];
    });
    const [, middleX, middleY, halfM, heightM, periodS, way] = land, rows = new Float32Array(32 * NODES * NODES);
    for (let i = 0; i < NODES * NODES; i++) rows.set(solved.subarray(GIVEN * i, GIVEN * (i + 1)), 32 * i);
    const waves = seconds / periodS!, count = spots.length / 4, number = (x: number) => x.toFixed(6);
    const code = `${lattice}
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read> spots: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
fn shore_row(row: u32) -> vec4f { return rows[row]; }
${shoreWords}
${noise}
fn shore_look(p: vec3f, seed: u32) -> f32 { return shore_noise(p, seed); }
fn shore_grain(p: vec3f) -> vec4f { return vec4f(shore_noise(p, 1u)); }
${map}
fn shore_known(map: ShoreMap, n: i32, crestM: f32) -> vec2f { return vec2f(shore_size(map.seed, n, crestM), shore_late(map.seed, n, crestM)); }
${surf}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let shore = ShoreMap(0u, 0u, ${NODES}u, ${number(halfM!)}, vec2f(${number(middleX!)}, ${number(middleY!)}), ${number(heightM!)}, ${number(periodS!)},
    vec2f(${number(Math.cos(way!))}, ${number(Math.sin(way!))}), 9.81, ${SEED}u, ${number(waves % 1)}, ${Math.floor(waves)}, ${number(seconds)}, 0.0, 0u, 0, 1);
  let spot = spots[id.x];
  let u = shore_surf(shore, shore_place(shore, spot.xy, true), spot.z, spot.z, true);
  answer[2u * id.x] = vec4f(u.heightM, u.front, u.life, u.fresh);
  answer[2u * id.x + 1u] = vec4f(u.plume, u.shine, u.wet, 0.0);
}`;
    const out = runNative(code, [rows, new Float32Array(spots), new Float32Array(8 * count)], count);
    const named = { heightM: [0, 0], life: [2, 5], fresh: [3, 6], plume: [4, 7], shine: [5, 9], wet: [6, 10] } as const;
    for (const [name, [here, there]] of Object.entries(named)) {
      let worst = 0, held = 0;
      // source: OURS, the fronts have a curve of their own here, with a lip and lumps, and are left out; nor do the waves of a steep shore break as raggedly here, which moves one by some hundredths of a second
      for (let i = 0; i < count; i++) if (out[8 * i + 1] === 0) { held++; worst = Math.max(worst, Math.abs(out[8 * i + here]! - told[TOLD * i + there]!)); }
      expect(held).toBeGreaterThan(0.6 * count);
      expect(worst, `${name} after ${seconds} s`).toBeLessThan(0.02);
    }
  }
}, 180000);
