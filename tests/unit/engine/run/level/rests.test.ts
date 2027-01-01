import { expect, it } from 'vitest';
import { Arrivals } from '../../../../../src/engine/render/things/arrivals';
import { galaxies, type OpenGalaxy } from '../../../../../src/engine/render/level/galaxies';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { Comings } from '../../../../../src/engine/run/level/comings';
import { Arrival, GivingWay } from '../../../../../src/engine/run/level/gives-way';
import { ARRIVES_S, easedErrorPx, isUnderWay, passes, passesUnseen, Passing, PicturesStood } from '../../../../../src/engine/run/level/passing';
import { Waves, WAVES_APART_S } from '../../../../../src/engine/run/level/waves';
import { SystemNames } from '../../../../../src/session/map/names';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

// source: OURS, a page of sixty frames a second that draws only while it is asked to, with a standing eye and a standing clock
const FRAME_S = 1 / 60, FEW = 4;
const wood = { key: 'wood' }, all = (...keys: string[]) => new Map(keys.map(key => [key, key]));

// source: OURS, how each passes: `before` is the picture that stood, and each later call is a frame after something new has come; it answers with the shares that are seen
type Look = (passing: Passing, isNew: boolean) => readonly number[];
const users: Record<string, { readonly look: () => Look; readonly ends: readonly number[]; readonly withinS?: number }> = {
  'the share of a ring or of anything else': { ends: [1], look: () => { let share = 0, atS: number | undefined; return (passing, isNew) => { share = passes(passing, share, Number(isNew), atS); atS = passing.nowS; return [share]; }; } },
  'matter, air and ground that arrive': { ends: [1], look: () => { const one = new Arrival(); return (passing, isNew) => [one.step(isNew, passing)]; } },
  'what is lost again': { ends: [0], look: () => { const one = new Arrival(); return (passing, isNew) => [one.step(!isNew, passing)]; } },
  'the stars of a galaxy': { ends: [1], look: () => {
    const frames = flightFrames(1), camera = defaultCamera(64, 48), galaxy = { address: 'a', frame: frames.scene, radiusM: 1e30 } as unknown as OpenGalaxy, space = { frame: frames.scene, cell: [0, 0, 0] } as never;
    const level = galaxies({} as never, {} as never, space, camera, galaxy);
    return (passing, isNew) => {
      if (isNew) Object.assign(galaxy, { stars: {} });
      Array.from(level.here({ address: 'root' } as never, { camera, frames, passing, at: { frame: frames.scene, cell: [0, 0, 0], offset: [0, 0, 0] }, focalPx: 800 } as never));
      return [galaxy.starsCome!.shown];
    };
  } },
  'a wood that gives way': { ends: [1, 1], look: () => { const ways = new GivingWay(); return (passing, isNew) => { ways.step([wood], (_, side) => side === 'far' || isNew, passing); return ways.of('wood'); }; } },
  'a thing that comes and one that goes': { ends: [0, 1], look: () => {
    const comings = new Comings<string>();
    return (passing, isNew) => {
      const drawn = comings.drawn(isNew ? all('deer') : all('oak'));
      comings.step(drawn, () => !isNew, true, passing);
      return ['oak', 'deer'].map(key => { const [begins, ends] = comings.shows(key); return ends - begins; });
    };
  } },
  'the levels of a form, one after another': { ends: [1, 1, 1], withinS: 2 * ARRIVES_S, look: () => { const arrivals = new Arrivals(); return (passing, isNew) => arrivals.ripe(0, (isNew ? [0, 1, 2] : [0]).map(level => ({ level, needs: ['mesh' + level] })), passing); } },
  'the error that is allowed': { ends: [2], look: () => { let shownPx: number | undefined, atS: number | undefined; return (passing, isNew) => { shownPx = easedErrorPx(passing, shownPx, isNew ? 2 : 1, atS); atS = passing.nowS; return [shownPx]; }; } },
  'a name on the map': { ends: [255], look: () => {
    const names = new SystemNames(), camera = { ...defaultCamera(800, 600), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number] }, out = new FlatScene(), ink: number[] = [];
    const turned = cameraRotationMatrix(camera), ahead = [6, 7, 8].map(i => -1000 * turned[i]!) as [number, number, number];
    out.textWidth = () => 40;
    out.text = (_frame, _at, _text, colour) => { ink[0] = colour >>> 24; };
    return (passing, isNew) => {
      ink[0] = 0;
      names.begin();
      if (isNew) names.add(camera, cameraFocalPx(camera), 'a', ahead, 0, 'A', 0xffffffff, 1);
      names.draw(out, 0, camera, [], passing);
      return [...ink];
    };
  } },
  'a fade that waits for its wave': { ends: [1], withinS: WAVES_APART_S + ARRIVES_S, look: () => {
    const waves = new Waves();
    let share = 0, atS = 0, goes = false, earlier = false;
    return (passing, isNew) => {
      waves.frame(passing);
      if (!isNew) earlier ||= waves.takes();
      else if (goes ||= waves.takes()) share = passes(passing, share, 1, atS);
      atS = passing.nowS;
      return [share];
    };
  } },
};

it.each(Object.entries(users))('brings %s to its end while the eye and the clock stand, and then asks for nothing', (_, { look, ends, withinS = ARRIVES_S }) => {
  const passing = new Passing(5), see = look();
  let asked = true, passed = false, frames = 0, shares: readonly number[] = [];
  const draw = (isNew: boolean) => {
    const moves = isUnderWay(passing);
    passing.frame(passing.nowS + FRAME_S);
    shares = see(passing, isNew);
    asked = moves || isUnderWay(passing);
    return [...shares];
  };
  for (let i = 0; i < 2 * WAVES_APART_S / FRAME_S && (asked || i < 2); i++) draw(false);
  expect(asked, 'what stands asks for nothing').toBe(false);
  for (asked = true; asked && frames < 1000; frames++) { draw(true); passed ||= isUnderWay(passing); }
  expect(passed).toBe(true);
  expect(frames * FRAME_S).toBeLessThanOrEqual(withinS + FEW * FRAME_S);
  expect(shares).toEqual(ends);
  for (let i = 0; i < 30; i++) expect(draw(true)).toEqual(ends);
  expect(asked).toBe(false);
});

it('calls a passing unseen only where two pictures in a row stood as long as it takes', () => {
  const pictures = new PicturesStood(), see = (...nows: number[]) => nows.map(nowS => passesUnseen(pictures.next(nowS), ARRIVES_S));
  expect(see(10, 11, 12, 12.1, 13, 14)).toEqual([false, false, true, false, false, true]);
  pictures.forget();
  expect(see(15, 16, 17)).toEqual([false, false, true]);
});
