import { describe, expect, it } from 'vitest';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../src/core/result';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../../../src/engine/render/frame/choice';
import type { WorldHost } from '../../../../../../src/engine/render/level/open-world';
import type { GroundBody } from '../../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../../src/engine/render/level/world';
import { DEBUG } from '../../../../../../src/engine/run/config/debug-overlay';
import strangeBodyPlug from '../../../../../../src/kinds/land/planet/strange/plug';
import { strangeWorld, type StrangeBodySpace } from '../../../../../../src/kinds/land/planet/strange/world';
import { plugFaults } from '../../../../../../src/session/plug/register';
import type { Face, FaceName, Take } from '../../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../src/universe/common';
import type { StarSystem } from '../../../../../../src/universe/systems/record';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';

function makeMockBody(): { body: GroundBody; address: string } {
  const place = { galaxy: '10/2/3/4/0', star: [8, 1, 2, 3, 4] as const, body: 'egg-1' };
  const address = placeKey(place);
  const system: StarSystem = {
    spec: {
      seed: 42,
      age: 3.1,
      metallicity: 0.015,
      stars: [{ mass: 1.989e30, radius: 6.96e8, temperature: 5772, age: 3.1, spectral: 'G2V' }],
    },
    bodies: [
      {
        id: 'egg-1',
        name: 'Egg World',
        kind: 'planet',
        make: 'rock',
        mass: 5.97e24,
        radius: 6.37e6,
        day: 9000,
        tilt: 0.08,
        locked: true,
        warmth: 920,
        air: 2e4,
        orbit: { a: 8.5e8, e: 0.02, i: 0, omega: 0, Omega: 0, M0: 0, period: 32000 },
      },
    ],
  } as unknown as StarSystem;

  const body: GroundBody = {
    address,
    place,
    chart: {
      record: system,
      spheres: new Map(),
      resolved: new Set(),
    },
    sphere: {
      id: 'egg-1',
      name: 'Egg World',
      radiusM: 6.37e6,
      position: [1e8, 0, 0],
      albedo: 0.25,
    } as unknown as GroundBody['sphere'],
    system: universeFrame(),
    distanceM: 3.0e7,
    ring: false,
  };
  return { body, address };
}

describe('strange-body OpenWorld and plug integration', () => {
  it('registers a valid strange-body plug with imaginedLand off by default', () => {
    expect(plugFaults([strangeBodyPlug])).toEqual([]);
    expect(strangeBodyPlug.id).toBe('strange-body');
    expect(strangeBodyPlug.world?.under).toEqual(['systems']);
    expect(strangeBodyPlug.causes?.imaginedLand?.usual).toBe(0);
    expect(strangeBodyPlug.views?.map(v => v.id)).toEqual(['figure', 'gravity', 'chemistry']);
  });

  it('populates FlatSpace.strangeBodies, draws non-spherical mesh, and invalidates on moved', async () => {
    const { body, address } = makeMockBody();
    let emitMoved: ((places: readonly string[]) => void) | undefined;
    let woken = 0;
    let loaded!: () => void;
    const ready = new Promise<void>(resolve => { loaded = resolve; });

    const climateFace: Face<unknown> = {
      of: async () => failed({ kind: 'part-not-in-yet', what: 'climate' }),
      moved: hear => {
        emitMoved = hear;
        return () => { emitMoved = undefined; };
      },
    };
    const take: Take = async (name: FaceName) => {
      if (name === 'climate') return succeeded(climateFace as never);
      return failed({ kind: 'not-in-yet', face: name, asker: 'strange-body' });
    };

    const host: WorldHost = {
      seed: 42,
      how: NONE,
      take,
      cause: () => 0,
      wake: () => { woken++; loaded(); },
    };

    const world = strangeWorld(host);
    const request: BareRequest = {
      address: 'home',
      time: 0n,
      camera: defaultCamera(),
      frames: flightFrames(1),
      viewChanged: true,
      picture: 'raw' as never,
      debug: { ...DEBUG, system: 'strange-body/figure' },
    };
    const eye = { time: 0n } as unknown as Eye;
    const ask = { request, camera: request.camera, bodies: null };

    world.begin?.(request);
    const level = world.levels(ask)['strange-body']!;
    expect(level).toBeDefined();

    expect([...level.here(body, eye)]).toEqual([]);
    expect(world.late).toEqual([address]);
    await ready;
    expect(woken).toBeGreaterThan(0);
    expect(world.late).toEqual([]);
    expect(world.faults).toEqual([]);

    world.begin?.(request);
    const items = [...world.levels(ask)['strange-body']!.here(body, eye)];
    expect(items).toHaveLength(1);
    const scene = new FlatScene();
    world.levels(ask)['strange-body']!.flat(items[0]!, eye, scene, 96, 0);

    const space = scene.spaces[0] as StrangeBodySpace;
    expect(space.strangeBodies).toHaveLength(1);
    expect(space.strangeBodies![0]!.address).toBe(address);
    expect(space.strangeBodies![0]!.reading.figure.kind).toBe('tidal-egg');
    expect(scene.patches.count).toBeGreaterThan(0);

    expect(emitMoved).toBeDefined();
    emitMoved!([address]);
    expect(world.news?.(request)).toBe(true);
    expect(world.about?.(address)).toMatchObject({ ok: true });
    expect(world.late).toEqual([address]);
  });
});
