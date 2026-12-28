import type { Sphere } from '../../../../../engine/simulate/worlds/scene';
import { type Maker, isRiver, type RiverMaps, type Stream, type Waves, streamOf, levelAt, wavesOf } from '../../../../../makers/land/local-ground/core';
import { broadAt } from '../../../../../makers/land/local-ground/makers';

export const streamIn = (s: Sphere): Maker | null => { const m = s.land?.place?.maker; return m && isRiver(m) ? m : null; };
export interface River { maps: RiverMaps; stream: Stream; waves: Waves; level: number; tilt: [number, number] }
export const riverOf = (maker: Maker, maps: RiverMaps): River => { const stream = streamOf(maker), z = levelAt(maker, stream.at)[0]!; const [x, y] = stream.at, l = levelAt(maker, [x + 2, y, x - 2, y, x, y + 2, x, y - 2]), falls = maker.startsWith('river ') && l.every(z => z > -1e6); return { maps, stream, waves: wavesOf(maker), tilt: falls ? [(l[0]! - l[1]!) / 4, (l[2]! - l[3]!) / 4] : [0, 0], level: (z < -1e6 ? 0 : z) - broadAt(maker, [0, 0])[0]! }; };
