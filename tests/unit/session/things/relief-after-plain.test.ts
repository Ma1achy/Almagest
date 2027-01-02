import { expect, it } from 'vitest';
import { cross, scale, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { COVERED_AT } from '../../../../src/engine/render/matter/surface/soil';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { inPicture, overHorizon } from '../../../../src/session/things/wishes';
import { patchOf } from '../../../../src/kinds/land/planet/land/ground/ask';
import { heightM, pageOf } from '../../kinds/land/planet/land/ground/seams';

const R = 1_737_400, FRAME_S = .4;
type Ask = Parameters<PageMaker<Patch>['ask']>;

it('asks for the relief of a page in the picture after its plain form has come, however long that form was on its way, and leaves none bare', () => {
  const back = unit([.3, .2, 1]) as Vec3, right = unit(cross([0, 1, 0], back)) as Vec3, down = scale(cross(back, right), -1) as Vec3;
  const plain = new Map<string, () => void>(), relief = new Map<string, () => void>(), reliefAsked = new Set<string>(), plainCame: string[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (...[job, done]: Ask) => {
    const name = [job.face, job.level, job.i, job.j].join('/'), give = () => { done(pageOf(R, job, !!job.relief, 1) as never, 1); }, of = job.relief ? relief : plain;
    if (job.relief) reliefAsked.add(name);
    of.set(name, give);
    return () => { if (of.get(name) === give) of.delete(name); };
  } } as PageMaker<Patch>);
  const view = { eye: scale(back, (R + heightM(R, back, 12, 1) + 400_000) / 1000) as Vec3, axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 400, widthPx: 500, heightPx: 300 };
  let n = 0;
  const picture = () => { ground.select(view, true, ++n * FRAME_S, new RowRoom(1 << 30)); ground.end(); };
  const give = (all: Map<string, () => void>, most = Infinity) => { const names = [...all.keys()].slice(0, most); for (const name of names) { const one = all.get(name)!; all.delete(name); one(); } return names; };
  for (let k = 0; k < 60; k++) {
    picture();
    // each plain page stands twelve pictures on its way, longer than the way down takes to be whole
    if (k % 12 === 11) plainCame.push(...give(plain));
    if (k % 3 === 2) give(relief, 20);
  }
  for (let k = 0; k < 200 && (plain.size || relief.size || k < 3); k++) { picture(); give(plain); give(relief); }
  picture();
  expect(plainCame.length, 'some pages came plain first').toBeGreaterThan(6);
  expect(ground.sheets, 'no page that stands is without its relief').toBe(0);
  const stand = ground.select(view, true, ++n * FRAME_S, new RowRoom(1 << 30)).filter(({ slot, edges, name: { face, level, i, j } }) => {
    if (slot < 0 || !level || (edges >> COVERED_AT & 15) === 15) return false;
    const { mid, reach } = patchOf(R / 1000, face, level, i, j), middle = mid.map(x => x * R / 1000) as Vec3;
    return overHorizon(view.eye, mid, 2 * Math.asin(Math.min(1, reach / (2 * R / 1000))), R / 1000, R / 1000) && inPicture(view, middle, reach);
  });
  ground.end();
  const bare = stand.filter(({ name }) => plainCame.includes([name.face, name.level, name.i, name.j].join('/')) && !reliefAsked.has([name.face, name.level, name.i, name.j].join('/')));
  expect(stand.length).toBeGreaterThan(6);
  expect(bare.map(({ name }) => name), 'plain pages whose relief was never asked for').toEqual([]);
  ground.close();
}, 60_000);
