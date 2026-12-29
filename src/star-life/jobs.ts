import type { JobSource } from '../engine/jobs';
import { farStars, makeArc } from './arc';
import { APPROVED } from './places';
import { fieldOf, STAR_LIFE, type LineAsk } from './life';
import type { MatStar } from './mat';
import { room, type RoomId } from './cell/rooms';
import { lay } from './cell/tree';
import { crowdFace, tilesAsHalves } from './quarry';

export const STAR_LIFE_WORK: JobSource = { id: STAR_LIFE.id, jobs: { arc: { ...STAR_LIFE.jobs!.arc!, run: (a: LineAsk) => ({ ...makeArc({ ...a, field: fieldOf(a.field) }), stars: farStars(APPROVED) }) }, cells: { ...STAR_LIFE.jobs!.cells!, run: (a: { room: RoomId }) => a.room === 'swarm' ? tilesAsHalves() : lay(room(a.room)) }, crowd: { ...STAR_LIFE.jobs!.crowd!, run: (a: { key: number; face: number }) => crowdFace(a) } } };
/** The kept star's field as the growth reads it. */
export const keptField = (): MatStar['field'] => { const f = fieldOf('kept'); return { m: [f.m[0]!, f.m[1]!, f.m[2]!], rss: f.rss, poles: f.poles.map(p => ({ at: [p[0]!, p[1]!, p[2]!], q: p[3]! })) }; };
