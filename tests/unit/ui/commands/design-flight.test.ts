import { expect, it } from 'vitest';
import { broken } from '../../../../src/core/result';
import { isUniverse } from '../../../../src/core/random/universe';
import type { Ground } from '../../../../src/kinds/land/planet/land/ground/gives';
import { groundDesignNames } from '../../../../src/session/worlds/design/ground';
import { starDesignNames } from '../../../../src/session/worlds/design/star';
import { flightTarget } from '../../../../src/session/flight/address';
import { LAND_VIEWS } from '../../../../src/kinds/land/planet/land/views';
import { NONE } from '../../../../src/universe/common';
import { catalogueAddress } from '../../../../src/universe/catalogue/address';
import { placeParts } from '../../../../src/universe/address/place-key';

it('opens every land design both by name and its full world address without catalogue faces', async () => {
  const take: Parameters<typeof flightTarget>[0] = face => broken('A design must open without catalogue face ' + face);
  const resolve = (address: string) => flightTarget(take, { seed: 123, how: NONE }, { address, moment: 0n });
  const paths = new Set<string>();
  expect(groundDesignNames).toEqual(expect.arrayContaining([...LAND_VIEWS.map(view => view.id), 'place-l-tundra', 'ground-mars']));
  for (const name of groundDesignNames) {
    const opened = await resolve(name);
    expect(opened, name).toMatchObject({ ok: true, value: { kind: 'system', galaxy: name, body: 'world' } });
    if (!opened.ok) return;
    const { address } = opened.value;
    expect(paths.has(address), address).toBe(false);
    paths.add(address);
    expect(placeParts(address)).toMatchObject({ ok: true, value: { galaxy: name, body: 'world' } });
    await expect(resolve(address)).resolves.toEqual(opened);
    await expect(resolve(address.replace(/>world$/, '>absent'))).resolves.toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'body absent' } });
  }
});

it('gives each supplied reference picture a source and a resolved address or missing input', async () => {
  const { default: shots } = await import('../../../../src/session/flight/shots.json');
  const records: Readonly<Record<string, { address: string | null; old: string; source?: string; reason?: string; seed: number | null }>> = shots;
  const { designNamed } = await import('../../../../src/session/worlds/design');
  const supplied = Object.entries(records).filter(([, shot]) => shot.source !== undefined);
  expect(supplied.length).toBeGreaterThan(0);
  const oldFiles = new Set<string>();
  for (const [name, shot] of supplied) {
    expect(shot.source?.trim(), name).toBeTruthy();
    expect(shot.old.trim(), name).toBeTruthy();
    expect(oldFiles.has(shot.old), name).toBe(false);
    oldFiles.add(shot.old);
    if (shot.reason !== undefined) { expect(shot.reason.trim(), name).toBeTruthy(); continue; }
    expect(shot.address, name).toBeTruthy();
    expect(placeParts(shot.address!).ok, name).toBe(true);
    const galaxy = shot.address!.split('>')[0] ?? '';
    if (catalogueAddress(galaxy).ok) { expect(isUniverse(shot.seed), name).toBe(true); continue; }
    expect(designNamed(galaxy), name).toMatchObject({ address: shot.address, seed: shot.seed });
  }
});

it('asks every shot for a universe that exists', async () => {
  const { default: shots } = await import('../../../../src/session/flight/shots.json');
  const asked = Object.entries(shots).filter(([, shot]) => !('reason' in shot) && shot.seed !== null);
  expect(asked.filter(([, shot]) => !isUniverse(shot.seed)).map(([name]) => name)).toEqual([]);
});

it('opens every star design at the eye of its original', async () => {
  const take: Parameters<typeof flightTarget>[0] = face => broken('A design must open without catalogue face ' + face);
  const { designNamed } = await import('../../../../src/session/worlds/design');
  for (const name of starDesignNames) {
    const opened = await flightTarget(take, { seed: 1, how: NONE }, { address: name, moment: 0n });
    expect(opened, name).toMatchObject({ ok: true, value: { kind: 'system', galaxy: name, body: 'A' } });
    const { scene, body } = designNamed(name)!, star = scene.spheres.find(sphere => sphere.id === body)!;
    expect(Math.hypot(...star.position.map((x, axis) => x - scene.look!.eye[axis]!)), name).toBeGreaterThan(star.radiusM);
  }
});

it('reads designed ground height from the same made surface and identifies missing ground history', async () => {
  const [{ designedFace }, { designNamed }, { unit, sub }, { failed }] = await Promise.all([
    import('../../../../src/session/worlds/design/face'), import('../../../../src/session/worlds/design'),
    import('../../../../src/core/math/vec'), import('../../../../src/core/result'),
  ]);
  const design = designNamed('kind-spring-pool')!;
  const asked = { address: design.address, moment: 0n };
  const absent = { of: async () => failed({ kind: 'nothing-there', address: asked.address, what: 'catalogue place' }) };
  const take: Parameters<typeof flightTarget>[0] = face => broken('A design ground sample must come from its maker: ' + face);
  const face = designedFace('ground', absent, take);
  const answer = await face.of(asked);
  expect(answer).toMatchObject({ ok: true, value: { radiusM: 6371000, land: { seed: design.seed } } });
  if (!answer.ok) return;
  const ground = answer.value as Ground;
  const world = design.scene.spheres.find(sphere => sphere.id === design.body)!;
  const direction = unit(sub(design.scene.look!.eye, world.position));
  expect(ground.reliefAt!({ direction, cellM: 1 })).toMatchObject({ ok: true, value: expect.any(Number) });
  expect(ground.at({ direction, cellM: 1 })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  await expect(designedFace('ages', absent, take).of(asked)).resolves.toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'age told of ' + design.name } });
});

it('opens a visited design under the galaxy level, and makes none of the others for it', async () => {
  const [{ designBranches }, { designNamed }, { positionAt }, { bareCamera }, { isDesignBranch }] = await Promise.all([
    import('../../../../src/session/worlds/design/branches'), import('../../../../src/session/worlds/design'),
    import('../../../../src/core/physics/frames/coordinates'), import('../../../../src/session/flight/galaxy-eye'),
    import('../../../../src/session/worlds/branches'),
  ]);
  const design = designNamed('mars-ground')!;
  const { frame } = design.scene;
  const scene = frame.parent!.parent!;
  const at = positionAt(frame, design.scene.look!.eye);
  const eye = { address: '10/273/448/247/0', seed: 123, time: 0n, camera: bareCamera(64, 48),
    frames: { scene, known: [scene] }, at, sceneOffset: [0, 0, 0] as [number, number, number], focalPx: 50 };
  const branches = designBranches({ here: () => [], size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }), children: () => [], flat: () => {} }, new Map([[frame.id, design.scene]]));
  const [branch, ...others] = branches.here(eye, eye);
  expect(others).toEqual([]);
  expect(branch).toBeDefined();
  expect(branches.children(branch!, eye)).toEqual(['stars']);
  expect(isDesignBranch(branch!) && branch!.standing!().frame.id).toBe('mars-ground');
});

it('preserves the address read from a design mark or ground tile', async () => {
  const { pictureAddress } = await import('../../../../src/session/inquiry/picture-address');
  const address = 'mars-ground>0/3/0/0/4>world';
  expect(pictureAddress(address, new Map())).toBe(address);
  expect(pictureAddress(address + '>ground 1/2/3/0', new Map(), 'rock')).toBe(address + '>ground 1/2/3/0>thing rock');
  expect(pictureAddress('mars-ground>0/3/0/0/5>world', new Map())).toBeUndefined();
});
