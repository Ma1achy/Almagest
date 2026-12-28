

export function integrateOverSphere(evalDir: (dir: readonly [number, number, number]) => number): number {
  const nCos = 4000;
  const nPhi = 64;
  const dCos = 2 / nCos;
  const dPhi = (2 * Math.PI) / nPhi;
  let sum = 0;
  for (let i = 0; i < nCos; i++) {
    const cosT = -1 + (i + 0.5) * dCos;
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
    for (let j = 0; j < nPhi; j++) {
      const phi = (j + 0.5) * dPhi;
      const dir: readonly [number, number, number] = [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
      sum += evalDir(dir) * dCos * dPhi;
    }
  }
  return sum;
}
