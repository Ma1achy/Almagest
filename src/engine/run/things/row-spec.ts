import type { MaterialRow } from '../../../core/physics/matter/types';

export type Two = readonly [number, number];
type Three = readonly [number, number, number];
export type Four = readonly [number, number, number, number];
export interface FieldValue { f32: number; u32: number; vec2f: Two; vec3f: Three; vec4f: Four; quat: Four; material: MaterialRow; unorm4: Four; half2: Two }
export type FieldType = keyof FieldValue;
export type Fields = Readonly<Record<string, FieldType>>;
export interface RowSpec { fixed: Fields; time?: Fields; band?: Fields }
export type Block = 'fixed' | 'time' | 'band';
type Of<F> = F extends Fields ? { -readonly [K in keyof F]: FieldValue[F[K]] } : unknown;
export type BlockValues<S extends RowSpec, B extends Block> = Of<S[B]>;
