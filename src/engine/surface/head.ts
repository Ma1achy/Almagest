/** The head of an item: what the engine tells the shader about it each frame. A kind reads it as `it`. */
import { RowLayout } from '../rows';

export const HEAD = new RowLayout({ fixed: {
  /** Its origin from the eye, m, on the view's axes (right, down the picture, back). */
  at: 'vec3f',
  /** First word of the kind's own row: K_read(it.row). */
  row: 'u32',
  /** The item's axes on the view's. */
  x: 'vec3f', /** First word of what the level's job made. Put in by the draw, not written here: groups of one thing may be drawn at different levels. */ made: 'u32',
  y: 'vec3f', level: 'u32',
  z: 'vec3f', item: 'u32',
  /** Straight up, on the item's axes. `body`: the world it stands on, a row of the spheres. */
  up: 'vec3f', body: 'u32',
  /** Towards the middle of the strongest sun, a unit vector on the item's axes: also when something stands before it. */
  sun: 'vec3f',
  /** What moves past it, m/s on the item's axes (field `medium`), and how warm it is, K. */
  wind: 'vec3f', kelvin: 'f32',
  /** Height of its origin over the sphere, km. */
  rise_km: 'f32',
  /** Which kind it is, for the engine. */
  sort: 'u32',
  /** How far it has come in, 0 to 1: 1 but for the first moments after its cell was filled. `arrived` in kind.wgsl reads it. */
  there: 'f32',
  /** Which of the level's meshes. Put in by the draw, like `level` and `made`. */
  mesh: 'u32',
  /** Share of its mesh that is shown: 1 but for far things on their way to being a point of light (points.ts). */
  shown: 'f32',
  /** First word of its joints; 0 without any. */
  joints: 'u32',
  /** First word of its first piece. */
  pieces: 'u32',
  /** Radians a pixel of the picture is wide in its middle. The sun view is told the picture's too: a shadow follows what is seen. */
  pixel: 'f32',
  /** Of the ground it stands on: roots of the shares it sends back in the bands; the last 0: nobody knows, and the mean of its world stands in. */
  soil: 'unorm4',
} });
export const headCode = () => HEAD.wgsl('head', 'Head');
