/** Pieces of floating land, made here one after the other; the old maker shared them out to threads and kept them on disk (alien-lands/bake.ts). */
import { Mesh } from '../living-ground/kit.ts';
import { type Isle, body } from './islands.ts';
import { net } from './net.ts';
export function bake(list: { i: Isle; cell: number }[], mat: number): Promise<Mesh[][]> { return Promise.resolve(list.map(({ i, cell }) => { const B = body(i, 1); return [net(B.f, { lo: B.lo, hi: B.hi, cell, steep: 1.5, rough: B.rough, mat }, new Mesh())]; })); }
