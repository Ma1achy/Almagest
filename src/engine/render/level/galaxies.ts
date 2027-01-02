import { smoothstep01 } from '../../../core/math/smooth';
import type { CameraState } from '../camera/flight/state';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { viewAxes } from '../camera/flight/view-axes';
import type { FlatFirstStars, FlatStars } from '../debug-picture/points/stars';
import type { FlatSpace } from '../debug-picture/scene';
import { mpcToMetres } from '../../simulate/web/entries';
import { type WebCell, type WebTree } from '../web/tree';
import { Arrival } from '../../run/level/gives-way';
import type { Cell, Eye, WorldLevel } from './world';
import type { StarHome } from '../star-life/level';

/** Radius on the picture from which a galaxy is more than its mark, px. source: tools/measure/perf, some tens of galaxies in a filament's picture are as wide, and hundreds from 3 px */
export const OPEN_PX = 8;
export const WHOLE_PX = 100;
// source: OURS, the stars drawn from a galaxy's laws come with its size, so that one that was near once looks as one that was not
export const fieldShown = (radiusPx: number) => smoothstep01(WHOLE_PX, 2 * WHOLE_PX, radiusPx);
export const marksFor = (radiusPx: number, perPx2: number) => perPx2 * Math.max(0, radiusPx ** 2 - OPEN_PX ** 2);
const metresOf = (unitPc: number) => unitPc * 1000 / PC_PER_KM;

export interface OpenGalaxy {
  readonly address: string;
  readonly frame: Frame;
  readonly radiusM: number;
  first?: FlatFirstStars; stars?: FlatStars;
  starsCome?: Arrival;
}
// source: the light of a galaxy as the web's dot has it, before it opens
export interface GalaxyDot { readonly lightSun: number; readonly form: number }
export interface Galaxies {
  open(tree: WebTree, number: number, radiusPx: number): OpenGalaxy | undefined;
}

export function starsWithinM(haloMassSun: number) {
  // source: galaxies' half-light radii are some 0.015 of their halo's virial radius (Kravtsov 2013), 206 kpc at 1e12 Suns; stars are drawn to some fifteen of those
  return metresOf(46e3 * Math.cbrt(haloMassSun / 1e12));
}
export const opensM = (haloMassSun: number) => starsWithinM(haloMassSun) / OPEN_PX;

export function galaxies(source: Galaxies, tree: WebTree, { frame, cell: origin }: FlatSpace, camera: CameraState, resident?: OpenGalaxy): WorldLevel<StarHome, Cell> {
  let eyeMpc: Vec3 | undefined, rows: Vec3[] | undefined;
  const inPicture = (d: Vec3, radius: number, eye: Eye) => {
    const [right, down, back] = (rows ??= viewAxes(eye.camera, eye.frames, frame)) as [Vec3, Vec3, Vec3], along = (a: Vec3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    const away = -along(back), w = camera.width / (2 * eye.focalPx), h = camera.height / (2 * eye.focalPx);
    return away > -radius && Math.abs(along(right)) - w * away < radius * Math.hypot(1, w) && Math.abs(along(down)) - h * away < radius * Math.hypot(1, h);
  };
  const eyeIn = (eye: Eye) => {
    if (eyeMpc) return eyeMpc;
    const { cell, offset } = convert(eye.at, frame);
    const axisMpc = (i: 0 | 1 | 2) => ((cell[i] - origin[i]) * (frame.cellSize || 0) + offset[i]) * tree.unitMpc;
    return eyeMpc = [axisMpc(0), axisMpc(1), axisMpc(2)];
  };
  const home = (galaxy: OpenGalaxy, eye: Eye, dot?: GalaxyDot): StarHome => {
    (galaxy.starsCome ??= new Arrival()).step(!!galaxy.stars, eye.passing);
    return {
      address: galaxy.address, galaxy, dot,
      standing: () => ({ is: galaxy.stars ? 'ready' : galaxy.first ? 'coarse' : 'missing', frame: galaxy.frame, position: [0, 0, 0] }), radiusM: galaxy.radiusM, camera,
      distanceM: metresOf(galaxy.frame.unitPc) * Math.hypot(...convert(eye.at, galaxy.frame).offset),
    };
  };
  return {
    steady: true,
    *here(cell, eye) {
      if (!('node' in cell)) {
        if (resident) {
          const local = home(resident, eye);
          if (local.radiusM * eye.focalPx > OPEN_PX * local.distanceM) yield local;
        }
        return;
      }
      const [x, y, z] = eyeIn(eye);
      for (const number of tree.galaxiesOf(cell as WebCell)) {
        const d: Vec3 = [tree.xMpc[number]! - x, tree.yMpc[number]! - y, tree.zMpc[number]! - z], awayM = mpcToMetres(Math.hypot(...d));
        const boundM = starsWithinM(tree.haloMassSun[number]!), widePx = boundM * eye.focalPx / awayM;
        const galaxy = widePx > OPEN_PX && inPicture(d, boundM / mpcToMetres(1), eye) ? source.open(tree, number, widePx) : undefined;
        if (!galaxy || galaxy === resident) continue;
        yield home(galaxy, eye, { lightSun: tree.lightSun[number]!, form: tree.form[number]! });
      }
    },
    size: ({ distanceM, radiusM }) => ({ distanceM, radiusM, errorM: radiusM / OPEN_PX }),
    children: ({ galaxy }) => galaxy.first || galaxy.stars ? ['stars'] : [],
    flat() {},
  };
}
