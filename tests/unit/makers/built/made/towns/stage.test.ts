import { valueOf } from '../../../../names/value';
import { expect, it } from 'vitest';
import { groundOf } from '../../../../../../src/engine/simulate/surface/frame';
import { Things } from '../../../../../../src/engine/run/things/index';
import { cellsRound } from '../../../../../../src/engine/run/things/place';
import { turnBy, inFrame } from '../../../../../../src/core/physics/frames/stand';
import { madeThing } from '../../../../../../src/kinds/built/constructed-models/world';
import { PICTURES } from '../../../../../../src/makers/built/made/pictures';
import { LISTED, VIEWS, madeStage } from '../../../../../../src/session/worlds/made-stage';
import { livingSphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';

it('lists only pictures of the makers, each once', () => { const names = LISTED.map(([n]) => n); expect(names.filter(n => !PICTURES.some(p => p[0] === n))).toEqual([]); expect(new Set(names).size).toBe(names.length); });
it.each(['coast', 'station', 'dock'])('%s stands before the eye', name => {
  const s = valueOf(madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM))), l = s.laid![0]!, world = s.spheres.find(b => b.id === l.body)!, things = new Things();
  things.follow([madeThing], s); const settings = things.chosen['made-thing'] as { laid: string }; expect(JSON.parse(settings.laid)).toHaveLength(1);
  const eyeM = s.look!.eye.map((x, i) => x - world.position[i]!) as [number, number, number], { cellM, reachM } = madeThing.place!.layers[0]!, cells = cellsRound({ body: 'world', frame: groundOf(s, 'world'), radiusM: world.radiusM, gravity: 9, seed: 1, eyeM }, cellM, reachM);
  const ctx = { seed: 1, settings, body: { id: 'world', radiusM: world.radiusM, gravity: 9 }, fields: null as never, chance: () => 0, chanceIn: () => () => 0 }, items = cells.flatMap(c => [...madeThing.place!.items(ctx, c)]);
  expect(cells.map(c => c.at)).toEqual([[0, 0, 0]]); expect(cellsRound({ body: 'world', frame: groundOf(s, 'world'), radiusM: world.radiusM, gravity: 9, seed: 1, eyeM: eyeM.map(x => -x) as [number, number, number] }, cellM, reachM)).toEqual(cells); expect(items.length).toBeGreaterThan(0);
  const v = VIEWS[name]!, to = v.look.map((x, i) => x - v.eye[i]!), there = items[0]!.place.offset.map((x, i) => x + world.position[i]!), d = v.eye.map((_, i) => there[i]! - s.look!.eye[i]!);
  expect(Math.hypot(...d)).toBeCloseTo(Math.hypot(...v.eye), 2);
  expect(inFrame(l.turn, to.map(x => x / Math.hypot(...to)) as [number, number, number]).reduce((a, x, i) => a + x * s.look!.fwd[i]!, 0)).toBeCloseTo(1, 9); expect(turnBy(l.turn, [0, 0, 1])).toHaveLength(3);
}, 60_000);
