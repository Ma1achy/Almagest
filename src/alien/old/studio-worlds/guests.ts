// The old maker's own words (cloud/studio-worlds 4547f3268, photoreal/tools/objects/studio-worlds/guests.ts) for life of studio-life and buildings of studio-peoples in a place. Who puts them there is not here yet: a place asks for `host` and `founder` only when it is given them. Do not edit; ask it from outside.
import type { Scene, V3 } from '../living-ground/kit.ts';
import type { Field } from './fields.ts';
import type { Mark, Marks } from './marks.ts';
import type { Stage } from './stage.ts';
/** thing: a record of studio-life. at: x, y, size, turn. on: set it on every body of a set (index), its size the half width times `per`. d, share, r, where: strewn. foot: on a level instead of the land. skip: parts left out, as when the place already has the pillar. */
export interface Guest { thing: string; at?: number[][]; on?: number; per?: number; d?: number; share?: number; r?: [number, number]; where?: Field; /** only where a standing thing has marked the ground */ mark?: Mark; z?: [number, number]; size?: [number, number]; foot?: number; sink?: number; skip?: string[]; forms?: number; yaw?: number; loose?: number; level?: number; t?: number }
/** What a people of ../studio-peoples has built, set down in a place: their record, their things by name, laid out by their own layers (`how`, `thing`, `at`, `yaw`, `vars` ..) in the place's own metres. Off unless a drawing asks for it (people=1). */
export interface Town { people: string; layers: Record<string, unknown>[] }
export type Host = (sc: Scene, s: Stage, list: Guest[], land: (x: number, y: number, fp: number) => number, stood: { x: number; y: number; z: number; R: number; tall: number; yaw: number }[][], eye: V3, pix: number, seen: (x: number, y: number, r: number) => boolean, marks: (m: Mark) => Marks) => number;
export type Founder = (sc: Scene, t: Town, seed: number, land: (x: number, y: number, fp: number) => number, eye: V3, R: number) => number;
