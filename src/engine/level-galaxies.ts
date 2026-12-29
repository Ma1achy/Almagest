import type { CameraState } from '../core/camera';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../core/frames';
import { viewAxes } from '../core/view-axes';
import type { FlatFirstStars, FlatStars } from './flat-stars';
import type { FlatSpace } from './flat-scene';
import { mpcToMetres, type WebCell, type WebTree } from './web-tree';
import type { Eye, WorldLevel } from './world-level';
import type { StarHome } from './level-stars';

/** Marks of stars for each square pixel of a galaxy: they stand apart until all are there. */
export const MARKS_PER_PX2 = 0.1;
/** Radius on the picture from which a galaxy is more than its mark, px: there it has room for a first star. */
const OPEN_PX = 1 / Math.sqrt(MARKS_PER_PX2);
const metresOf = (unitPc: number) => unitPc * 1000 / PC_PER_KM;

/** A galaxy of the catalogue whose record is there. */
export interface OpenGalaxy {
  readonly address: string;
  readonly frame: Frame;
  /** Holds its stars, m. */ readonly radiusM: number;
  /** Some of its stars, and all of it. None yet: its mark stands. */ first?: FlatFirstStars; stars?: FlatStars;
}
/** Whoever makes galaxies from their addresses. As many are open at once as their sizes on the picture ask for. */
export interface Galaxies {
  /** Asked for with its radius on the picture, px. Nothing while its record is not there. */
  open(tree: WebTree, number: number, radiusPx: number): OpenGalaxy | undefined;
}

/** Radius that holds the stars of a galaxy in a halo of so many Suns, m: a bound until its record is there. */
export function starsWithinM(haloMassSun: number) {
  // source: galaxies' half-light radii are some 0.015 of their halo's virial radius (Kravtsov 2013), 206 kpc at 1e12 Suns; stars are drawn to some fifteen of those
  return metresOf(46e3 * Math.cbrt(haloMassSun / 1e12));
}
export const opensM = (haloMassSun: number) => starsWithinM(haloMassSun) / OPEN_PX;

/** The galaxies of a cell of the web that are wider than their marks. The cell's own marks stay: each galaxy's stars come round it, from the place where it stands. */
export function galaxies(source: Galaxies, tree: WebTree, { frame, cell: origin }: FlatSpace, camera: CameraState): WorldLevel<StarHome, WebCell> {
  let eyeMpc: number[] | undefined, rows: Vec3[] | undefined;
  /** Whether a ball so far from the eye, on the web's axes, reaches into the picture or a little beyond its edges. */
  const inPicture = (d: Vec3, radius: number, eye: Eye) => {
    const [right, down, back] = (rows ??= viewAxes(eye.camera, eye.frames, frame)) as [Vec3, Vec3, Vec3], along = (a: Vec3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    const away = -along(back), w = camera.width / (2 * eye.focalPx), h = camera.height / (2 * eye.focalPx);
    return away > -radius && Math.abs(along(right)) - w * away < radius * Math.hypot(1, w) && Math.abs(along(down)) - h * away < radius * Math.hypot(1, h);
  };
  const eyeIn = (eye: Eye) => {
    const { cell, offset } = convert(eye.at, frame);
    return eyeMpc ??= offset.map((x, i) => ((cell[i]! - origin[i]!) * (frame.cellSize || 0) + x) * tree.unitMpc);
  };
  return {
    steady: true,
    *here(cell, eye) {
      const [x, y, z] = eyeIn(eye) as [number, number, number];
      for (const number of tree.galaxiesOf(cell)) {
        const d: Vec3 = [tree.xMpc[number]! - x, tree.yMpc[number]! - y, tree.zMpc[number]! - z], awayM = mpcToMetres(Math.hypot(...d));
        const boundM = starsWithinM(tree.haloMassSun[number]!), widePx = boundM * eye.focalPx / awayM;
        const galaxy = widePx > OPEN_PX && inPicture(d, boundM / mpcToMetres(1), eye) ? source.open(tree, number, widePx) : undefined;
        if (!galaxy?.first && !galaxy?.stars) continue;
        // Its own frame tells the distance: the web's places are single numbers.
        const distanceM = metresOf(galaxy.frame.unitPc) * Math.hypot(...convert(eye.at, galaxy.frame).offset);
        yield { address: galaxy.address, galaxy, distanceM, radiusM: galaxy.radiusM, camera };
      }
    },
    size: ({ distanceM, radiusM }) => ({ distanceM, radiusM, errorM: radiusM / OPEN_PX }),
    children: () => ['stars'],
    // Narrower than its bound: its mark says it all.
    flat() {},
  };
}
