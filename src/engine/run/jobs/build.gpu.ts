export interface Build<R> { estimateMs(r: R): number; encode(enc: GPUCommandEncoder, r: R): void }
