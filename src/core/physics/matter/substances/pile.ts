// source: Kubelka and Munk 1931, diffuse reflectance of an infinite layer, a = 1 + absorption / scattering
export function pile(a: number): number {
  return a - Math.sqrt(a * a - 1);
}
