import type { Answer, Box } from '../../../../universe/address/faces';

export interface CloudBrick { readonly cells: readonly [number, number, number]; readonly waterKgM3: Float32Array; readonly iceShare: Float32Array }
export interface Clouds { brick(box: Box, cellM: number): Answer<CloudBrick> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly clouds: Face<Clouds> }
}
