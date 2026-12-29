import type { HeadlessSessionApi } from '../headless';
import { USUAL_UNIVERSE } from '../names/universe';
import { galaxyScene } from '../session/galaxy-scene';
import { HOME } from '../session/universe';
import { destination, universeFlight } from '../session/universe-flight';
import { drawnSeed } from '../universe/address';
import type { Galaxy } from '../universe/census/galaxy';
import { keyOf } from '../universe/sky';
import { showLevels, watchCatalogue } from '../ui/level-view';

export function openHome(s: Pick<HeadlessSessionApi, 'setInstrument' | 'setCamera'>, width: number, height: number) {
  s.setInstrument({ obs: { universeSeed: USUAL_UNIVERSE, universeAt: keyOf(HOME), redshiftZ: 0,
    enableDeepField: true, freezeDetectorNoise: true, presentMode: 1, shaderDebugMode: 0, cameraPreset: 'ideal_space' } });
  s.setCamera({ mode: 'fly', width, height, fovYDeg: 60, winding: 1, digitalZoom: 1, flyVel: [0, 0, 0], flyPos: [0, 0, 0] });
}

export async function flightFrames(s: HeadlessSessionApi, fps: number, magnitude: number) {
  const u = s.universe()!, watch = watchCatalogue(s.session, magnitude);
  const home = await u.record({ galaxy: HOME });
  u.stage.params = galaxyScene(home.galaxy as Galaxy, drawnSeed(u.seed, HOME), s.state().params.qualityTier);
  u.become(u.stage.params, keyOf(HOME));
  const path = universeFlight(home.place, await destination(u, u.stage.params.qualityTier), fps);
  const canvas = document.createElement('canvas');
  s.frameSeconds(1 / fps);
  let step = path.step(0);
  return {
    last: path.totalFrames,
    move(index: number) {
      step = path.step(index);
      s.clock.now = step.moment;
      u.put(step.eye, step.rows);
      u.tick(0);
    },
    ready() {
      if (u !== s.universe()) throw Error('The catalogue changed during the flight');
      if (u.trouble) throw Error(u.trouble);
      if (u.pending || !watch.ready && !u.search.reached || !s.atRest()) return false;
      u.tick(0);
      if (u.pending || !s.atRest()) return false;
      if (u.stage.key === path.target && !u.empty && !s.starSystem.saved) {
        s.starSystem.open(path.goal.system);
        return false;
      }
      if (step.frame === path.totalFrames && (!s.starSystem.inPicture || u.stage.key !== path.target || u.empty))
        throw Error('The destination star was not drawn');
      return true;
    },
    async read() {
      const frame = await showLevels(s.session, 'universe', canvas);
      const { levels, galaxies, counts, reachMpc, magnitude } = frame.catalogue!;
      const target = galaxies.find(g => g.answer.what === path.target);
      const disc = frame.covers.find(m => m.answer.what === path.goal.starId && m.answer.form === 'disc');
      if (step.frame === path.totalFrames && !disc) throw Error('No disc for the destination star in the body trace');
      const stars = frame.marks.filter(m => m.answer.what === 'star' || m.answer.form === 'disc').length;
      const row = { ...step, moment: String(step.moment), scene: u.empty ? null : u.stage.key, levels, counts,
        listed: u.last.count, reachMpc, magnitude, target: target?.answer.form ?? null, radiusPx: target?.radiusPx ?? null,
        stars, system: s.starSystem.inPicture, starRadiusPx: disc?.radiusPx ?? null };
      return { png: canvas.toDataURL().split(',')[1], row };
    },
  };
}
