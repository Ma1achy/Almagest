// source: app23.js L304–397, parabolic initial conditions.
export function relativeOrbitStart(Mt: number, rp: number, f0: number) {
  const rr0 = (2 * rp) / (1 + Math.cos(f0));
  const h = Math.sqrt(Mt * 2 * rp);
  const ox = rr0 * Math.cos(f0);
  const oy = rr0 * Math.sin(f0);
  const vr = (Mt / h) * Math.sin(f0);
  const vt = (Mt / h) * (1 + Math.cos(f0));
  const ovx = vr * Math.cos(f0) - vt * Math.sin(f0);
  const ovy = vr * Math.sin(f0) + vt * Math.cos(f0);
  return { ox, oy, ovx, ovy };
}
