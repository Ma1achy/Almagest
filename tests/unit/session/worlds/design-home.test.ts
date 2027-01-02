import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { parsecM } from '../../../../src/core/physics/constants';
import { childFrame, PC_PER_KM, positionAt, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import type { Eye } from '../../../../src/engine/render/level/world';
import type { StarHome } from '../../../../src/engine/render/star-life/level';
import { designNamed, designNames } from '../../../../src/session/worlds/design';
import { imaginedDesignNames } from '../../../../src/session/worlds/design/ground';
import { homedDesigns } from '../../../../src/session/worlds/design/home';
import { seatOf } from '../../../../src/session/worlds/design/scene';
import { designSystem } from '../../../../src/session/worlds/design/soon';
import { StandingDesigns } from '../../../../src/session/worlds/design/standing';
import { placeOf } from '../../../../src/universe/catalogue/place';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const FILE = new URL('../../../../src/session/worlds/design/places.json', import.meta.url);
const names = [...new Set([...designNames, ...imaginedDesignNames])].filter(name => designNamed(name)).sort();
const rows = names.map(name => { const { seed, at, reachM } = designNamed(name)!.place; return `  ${JSON.stringify(name)}: ${JSON.stringify([seed, ...at, reachM])}`; });
const written = `{\n${rows.join(',\n')}\n}\n`;
if (process.env.DESIGN_PLACES) writeFileSync(FILE, written);

it('keeps the place of every design as its maker gives it', () => {
  expect(readFileSync(FILE, 'utf8')).toBe(written);
  for (const name of ['star-pulsar-nebula', 'star-jet', 'star-nova-shell']) expect(designNamed(name)!.place.reachM, name).toBeLessThan(10 * parsecM);
});

it('stands an unvisited design at its home, in the galaxy that the search gives and in no other', async () => {
  const root = flightFrames(1).scene, asked: string[] = [], wake = vi.fn();
  const { home, reachM } = homedDesigns().find(({ name }) => name === 'mars-ground')!;
  const galaxyAt = (id: string, fromMpc = home.wish.fromMpc) => ({ address: id, radiusM: 1, distanceM: 1, camera: {}, galaxy: { address: id, stars: {}, frame: childFrame(root.parent!, { id, kind: 'galaxy', unitPc: root.unitPc, ...placeOf(fromMpc), radius: 40 }) } }) as unknown as StarHome;
  const found = galaxyAt('10/1/2/3/0'), other = galaxyAt('10/4/5/6/0'), far = galaxyAt(found.address, [home.wish.fromMpc[0] + 50, home.wish.fromMpc[1], home.wish.fromMpc[2]]);
  const designs = new StandingDesigns(wish => { asked.push(wish.start); return wish === home.wish ? found.address : undefined; }, wake);
  const seen = (galaxy: StarHome, away = 0, shown = new Map<string, unknown>(), time = 0n) => {
    const { frame } = galaxy.galaxy, at = [home.spot[0] + away, home.spot[1], home.spot[2]] as Vec3;
    return [...designs.in(galaxy, { at: positionAt(frame, at), time, focalPx: 500 } as Eye, shown)];
  };
  expect(seen(found, 1)).toEqual([]);
  expect(asked).toEqual([]);
  const near = 5 * reachM * 500 / (found.galaxy.frame.unitPc * 1000 / PC_PER_KM);
  expect(seen(found, near), 'its makers are fetched before it can be seen').toEqual([]);
  await vi.waitFor(() => { expect(wake).toHaveBeenCalledOnce(); }, 20_000);
  expect(seen(found, near)).toEqual([]);
  const [scene, ...rest] = seen(found);
  expect(rest).toEqual([]);
  expect(scene!.frame.radius * scene!.frame.unitPc).toBeCloseTo(reachM * 3.24e-17, 6);
  expect((await designSystem(scene!.frame.id))?.name).toBe(designNamed('mars-ground')!.name);
  expect(scene!.frame.parent).toEqual(seatOf(designNamed('mars-ground')!, found.galaxy.frame));
  expect(seen(found)[0]).toBe(scene);
  expect(seen(found, 0, new Map(), 1n)[0]!.frame).toBe(scene!.frame);
  expect(seen(other)).toEqual([]);
  expect(seen(far)).toEqual([]);
  expect(seen(found, 0, new Map([[scene!.frame.id, scene]]))).toEqual([]);
});
