/** The way down to a world whose ground is drawn late: heights over it fall without a jump, and the eye never goes under what is drawn. */
import { expect, it } from 'vitest';
import { convertVector } from '../../../src/core/frames';
import { groundHeight, world } from '../../../src/kinds/planet/land/relief';
import { holdPage } from '../../../src/kinds/planet/land/held';
import { makePage } from '../../../src/kinds/planet/land/page';
import { CELLS, faceOf, finestLevel } from '../../../src/core/cube';
import { drawnOf, systemFrames } from '../../../src/engine/body/scene';
import { wet } from '../../../src/kinds/planet/living/record';
import type { Engine } from '../../../src/ui/engine';
import { rig } from './rig';

type V3 = [number, number, number];
/** Height of the eye over the ball, and the way to it on the ground's axes. */
function eye(e: Engine) { const w = e.system!.spheres.find(s => s.id === 'world')!, g = systemFrames(e.system!).solid.find(s => s.ground.id.endsWith('/world/ground'))!, p = e.session.camera.place!.at, o = p.offset.map((x, i) => x + p.cell[i]! * 0) as V3;
  const v = p.frame.id === g.ground.id ? o : p.frame.id === g.frame.id ? convertVector(o, g.frame, g.ground) as V3 : null; if (!v) return null; const l = Math.hypot(...v); return { w, g, d: v.map(x => x / l) as V3, high: l - g.radius }; }

/** `late`: chance that a page asked for in a picture comes with it. Pages are asked for as the picture needs them: each level where a texel is wider than a 500th of the height. */
async function land(id: string, late: number, hours = 0) {
  const { m, engine, session, run } = rig(378, 236); m.attach(engine); engine.loadScene(id); engine.playing = false; run(.2); if (hours) { engine.toDate(Date.UTC(2026, 11, 25, hours)); run(2); } let n = 7; const chance = () => (n = n * 16807 % 2147483647) / 2147483647;
  const exact = (() => { const w = engine.system!.spheres.find(s => s.id === 'world')!; return { w, at: (h => (d: V3) => w.planet && wet(w.planet) ? Math.max(0, h(d)) : h(d))(groundHeight(world(w.land!, w.radiusM), 17)) }; })(), made = world(exact.w.land!, exact.w.radiusM);
  const came = new Set<string>(), heights: number[] = [], under: number[] = [], highs: number[] = [], where: V3[] = [], finest = finestLevel(exact.w.radiusM); engine.land();
  for (let k = 0; k < 6000 && (engine.trip || (engine as unknown as { landing: unknown }).landing); k++) {
    if (k % 10 === 0) await new Promise(r => setTimeout(r));
    run(1 / 30); const q = eye(engine); if (!q || q.high > 3e5) continue;
    for (let face = 0; face < 6; face++) if (!came.has(`${face}/0/0/0`) && chance() < late) { came.add(`${face}/0/0/0`); holdPage(q.w.land!, q.w.radiusM, { face, level: 0, i: 0, j: 0 }, makePage(made, face, 0, 0, 0)); }
    const { face, u, v } = faceOf(q.d), over = Math.max(1, q.high - exact.at(q.d));
    for (let level = 0; level <= finest; level++) {
      const size = 2 ** level, i = Math.floor((u + 1) / 2 * size), j = Math.floor((v + 1) / 2 * size), name = `${face}/${level}/${i}/${j}`; if (came.has(name)) continue;
      if (level && Math.PI / 2 * q.w.radiusM / size / CELLS < over / 1000) break;
      if (chance() < late) { came.add(name); holdPage(q.w.land!, q.w.radiusM, { face, level, i, j }, makePage(made, face, level, i, j)); }
      // One that is late holds its finer ones back.
      break;
    }
    const drawn = drawnOf(q.w.land!, q.w.radiusM, q.d); heights.push(q.high - exact.at(q.d)); highs.push(q.high); where.push(q.d); if (drawn) under.push(q.high - Math.max(drawn.high, q.w.planet && wet(q.w.planet) ? 0 : -Infinity));
  }
  // The last of it is for the feet.
  run(2); const left = eye(engine), stands = left ? left.high - exact.at(left.d) : Infinity;
  return { engine, session, stands, heights, highs, where, under, came: came.size };
}
it.each<[string, number, number?]>([['wet-world', 1], ['wet-world', .15], ['wet-world', .04], ['wet-world', .15, 8], ['wet-world', .15, 16], ['orbit-anvil', .4], ['orbit-anvil', .1]])('comes down to %s where a page comes with chance %f a picture', async (id, late, hours = 0) => {
  const { engine, stands, heights, highs, where, under, came } = await land(id, late, hours); console.log(id, late, hours, engine.over(engine.system!.spheres.find(s => s.id === 'world')!).height.toFixed(2), 'pictures', heights.length, 'pages', came, heights.filter((_, i) => i % 20 === 0).map(h => h.toFixed(h < 100 ? 1 : 0)).join(' '));
  expect(engine.trip).toBeNull(); expect(engine.walking).toBe(true); expect(heights.length).toBeGreaterThan(60); expect(came).toBeGreaterThan(5);
  expect(Math.min(...heights)).toBeGreaterThan(.2); expect(Math.min(...under)).toBeGreaterThan(.2); expect(heights.at(-1)!).toBeLessThan(1.7 + 3); expect(stands).toBeLessThan(2.2); expect(stands).toBeGreaterThan(1.2);
  // The eye itself goes down and never up by more than a little, whatever comes late. Its height over the ground does the same once it is over its spot; while it still crosses the world, far up, the ground may fall away under it by a crater's wall in one picture.
  const spot = where.at(-1)!, over = where.map(d => d[0] * spot[0] + d[1] * spot[1] + d[2] * spot[2] > 1 - 1e-12);
  for (let i = 1; i < heights.length; i++) {
    const say = `picture ${i}: eye ${highs[i - 1]!.toFixed(0)} to ${highs[i]!.toFixed(0)} m over the globe, ${heights[i - 1]!.toFixed(0)} to ${heights[i]!.toFixed(0)} m over the ground`;
    expect(highs[i]! - highs[i - 1]!, say).toBeLessThan(.02 * heights[i - 1]! + 5); if (over[i - 1]) expect(heights[i]! - heights[i - 1]!, say).toBeLessThan(.02 * heights[i - 1]! + 5); expect(heights[i]! / heights[i - 1]!, say).toBeGreaterThan(.55);
  }
}, 300000);
