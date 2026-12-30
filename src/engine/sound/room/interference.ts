// source: Chien & Soroka (1975), JSV 43, 9. Integrate squared complex pressure over an octave, integrating the phase factor exactly within each frequency interval.
export function octavePower(centreHz: number, directPower: number, lagS: number,
  reflection: (hz: number) => { re: number; im: number }, intervals = 32): number {
  const lowerHz = centreHz / Math.SQRT2, widthHz = lowerHz / intervals;
  const halfPhase = Math.PI * lagS * widthHz;
  const coherence = halfPhase ? Math.sin(halfPhase) / halfPhase : 1;
  const direct = Math.sqrt(directPower);
  let sum = 0;
  for (let i = 0; i < intervals; i++) {
    const hz = lowerHz + widthHz * (i + 0.5), phase = 2 * Math.PI * lagS * hz;
    const { re, im } = reflection(hz);
    sum += directPower + re * re + im * im + 2 * direct * coherence * (re * Math.cos(phase) + im * Math.sin(phase));
  }
  return sum / intervals;
}
