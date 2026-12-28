// source: Roberts (1969), Athanassoula (1992), Centaurus A and Cartwheel MIRI.
export function planarDustLight(radius: number, draw: number, logUmin: number, tauV0: number, sx: number, sy: number) {
  const qPah = Math.min(Math.max(0.036 - 0.005 * radius + (draw - 0.5) * 0.012, 0.006), 0.045);
  const logUClamped = Math.min(Math.max(logUmin, -0.85), 1.35);
  const irWeight = tauV0 * sx * sy * Math.exp(-0.30 * radius) * (1.0 + 0.65 * Math.max(logUClamped, 0));
  return { qPah, logUClamped, irWeight };
}
