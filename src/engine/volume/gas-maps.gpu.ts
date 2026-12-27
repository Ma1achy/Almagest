export interface GasMaps {
  maps: GPUTexture;
  params: GPUBuffer;
  bounds?: GPUBuffer;
  layers: { kept: number; lent: number; params: Float32Array; hydrogen: Float32Array; clouds: Float32Array; rMin: number; lnSpan: number; midplane: Float32Array }[];
  bytes(): number;
  midplaneRange(layer: number, from: number, to: number): [number, number];
  destroy(): void;
}
