import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import plug from '../../../../../src/engine/render/clear/plug';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../../src/engine/render/level/world';
import type { GroundSamples } from '../../../../../src/engine/render/matter/gives';
import { packRgba } from '../../../../../src/makers/land/waters/debug/map';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { placeKey } from '../../../../../src/universe/address/place-key';

it('shows bed transmission at the picture date and reports a missing column on the next date', async () => {
  const address = { galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222] as [number, number, number, number, number], body: 'C5' };
  const tile = { face: 0, level: 8, i: 128, j: 128 } as const;
  const page: GroundSamples = { tile, radiusM: 1000, pointsM: [[998, 0, 0]], names: [], shares: new Float32Array() };
  const ground = { address: placeKey(address), pictureKey: placeKey({ ...address, ground: tile }),
    frame: universeFrame(), patch: { radiusM: 1, distanceM: 5, errorM: 1 }, picturePage: () => page };
  const depths: number[] = [];
  const giver: Plug = { id: 'fixture', name: 'Fixture', ticket: 'test', gives: { waters: { open: async () => ({
    async of(asked) {
      expect(asked.address).toBe(ground.address);
      return succeeded<Waters>({ at({ heightM = 0 }) {
        depths.push(-heightM);
        if (asked.moment === 2n && heightM < 0) return failed({ kind: 'part-not-in-yet', what: 'bed light' });
        return succeeded({ surfacePresent: true, surfaceLevelM: 0, depthM: 2, wave: { oscillationM: .25, horizontalEastM: .25, horizontalNorthM: .5 }, ice: { lightTransmissionShare: 0.5 },
          column: { optics: { blueGreenRedWm2: heightM < 0 ? [3, 2, 1] : [4, 4, 4] } } } as unknown as WaterReading);
      } });
    },
  }) } } };
  const options = { seed: 11, how: NONE };
  let wake: () => void;
  const world = await plug.world.open({ ...options, take: facesFor([giver], options)(plug), wake: () => wake(), cause: () => 0 });
  expect(plug.world.under).toEqual(['ground']);
  for (const time of [1n, 2n]) {
    const ask = { request: { debug: { system: 'clear/thickness' }, time } } as WorldAsk;
    const eye = { time } as Eye;
    const ready = new Promise<void>(resolve => { wake = resolve; });
    world.begin!(ask.request);
    const level = world.levels(ask).clear!;
    expect([...level.here(ground, eye)]).toHaveLength(time === 1n ? 0 : 1);
    expect(world.late).toEqual([ground.address]);
    await ready;
    world.begin!(ask.request);
    const out = new FlatScene();
    for (const item of level.here(ground, eye)) level.flat(item, eye, out, 10, 1);
    world.drawView!(out, 'thickness', ask.request);
    if (time === 1n) {
      expect(out.marks.count).toBe(1);
      // source: waters/tile.ts waterTile (commit a089d793f), tile corners hold mean sea (surfaceLevelM - oscillationM) with no horizontal wave shift
      expect(Array.from(out.marks.floats.slice(0, 3))).toEqual([999.75, 0, 0]);
      expect(out.marks.words[3]).toBe(packRgba(0.125, 0.25, 0.375) >>> 0);
    } else {
      expect(out.marks.count).toBe(0);
      expect(world.faults?.join()).toContain('bed light');
    }
  }
  expect(depths.map(Math.abs)).toEqual([0, 2, 0, 2]);
});
