import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { framing, lensOf } from '../../../../src/session/map/camera';
import type { MapOf } from '../../../../src/session/map/gives';
import { pickMark } from '../../../../src/session/map/tree';
import { mapDesk } from '../../../../src/ui/map/desk';
import { valueOf } from '../../names/value';

const view = { widthPx: 800, heightPx: 600, most: 8 };
const thing = { address: 'g', name: 'thing', kind: 'galaxy', brightness: 0, positionM: [10, 0, 0] as [number, number, number], depthM: 1, radiusPx: 5 };

const map: MapOf = {
  view: (viewport, camera = framing('g', 100)) => {
    const lens = lensOf(viewport, camera, [[1, 0, 0], [0, -1, 0], [0, 0, 1]]);
    if (!lens.ok) return lens;
    const [xPx, yPx] = lens.value.see(thing.positionM)!;
    return succeeded({ address: 'g', camera, ruler: { lengthM: 1, px: 1 }, marks: [{ ...thing, xPx, yPx }], paths: [], missing: [], coming: [] });
  },
  settle: async () => { throw Error('The desk never waits'); },
  pick(viewport, xPx, yPx, camera) {
    const found = this.view(viewport, camera);
    return found.ok ? succeeded(pickMark(found.value.marks, xPx, yPx)) : found;
  },
  course: async () => { throw Error('not asked'); },
  route: async () => { throw Error('not asked'); },
};

it('marks what is chosen, and only then glides onto it', () => {
  const desk = mapDesk(map);
  const first = valueOf(desk.look(view)), mark = first.marks[0]!;
  expect(valueOf(desk.move(view, { kind: 'choose', xPx: mark.xPx, yPx: mark.yPx })).camera).toEqual(first.camera);
  expect(desk.marked?.name).toBe('thing');
  desk.move(view, { kind: 'centre' });
  let picture = valueOf(desk.tick(view, .3));
  expect(picture!.camera.offsetM[0]).toBeGreaterThan(0);
  picture = valueOf(desk.tick(view, .3));
  expect(picture!.camera.offsetM[0]).toBeCloseTo(10, 6);
  expect(valueOf(desk.tick(view, .1))).toBeNull();
});

it('zooms, slides and turns its own camera and goes home', () => {
  const desk = mapDesk(map), first = valueOf(desk.look(view)).camera;
  expect(valueOf(desk.move(view, { kind: 'zoom', factor: 4 })).camera.spanM).toBe(first.spanM / 4);
  expect(valueOf(desk.move(view, { kind: 'pan', dxPx: 60, dyPx: 0 })).camera.offsetM[0]).toBeLessThan(0);
  expect(valueOf(desk.move(view, { kind: 'turn', turnRad: 1, tiltRad: .5 })).camera).toMatchObject({ turnRad: 1, tiltRad: .5 });
  expect(valueOf(desk.move(view, { kind: 'home' })).camera).toEqual(first);
});
