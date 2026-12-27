export function morton3D(x: number, y: number, z: number, boundsXy = 4.5, boundsZ = 0.6): number {
  const qx = Math.min(Math.max(Math.floor(((x / boundsXy) * 0.5 + 0.5) * 1023), 0), 1023);
  const qy = Math.min(Math.max(Math.floor(((y / boundsXy) * 0.5 + 0.5) * 1023), 0), 1023);
  const qz = Math.min(Math.max(Math.floor(((z / boundsZ) * 0.5 + 0.5) * 1023), 0), 1023);
  const expand = (v: number): number => {
    let n = v & 0x3ff;
    n = (n | (n << 16)) & 0x30000ff;
    n = (n | (n << 8)) & 0x300f00f;
    n = (n | (n << 4)) & 0x30c30c3;
    n = (n | (n << 2)) & 0x9249249;
    return n >>> 0;
  };
  return (expand(qx) | (expand(qy) << 1) | (expand(qz) << 2)) >>> 0;
}
