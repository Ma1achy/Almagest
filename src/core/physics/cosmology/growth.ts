import type { Expansion } from './expansion';

type Background = ReturnType<Expansion['background']>;
interface State { linear: number; velocity: number; second: number; secondVelocity: number }

// source: Mészáros 1974, growing mode D = 1 + 3a/(2 a_eq) in radiation domination. D₂ sourced by −D².
export function initialGrowth(law: Expansion, inverseScale: number): State {
  const velocity = 1.5 * law.cold / ((law.photons + law.relativisticNeutrinos) * inverseScale);
  return { linear: 1 + velocity, velocity, second: -velocity, secondVelocity: -velocity };
}

// source: Bouchet et al. 1995, A&A 296, 575, first and second order Lagrangian growth in ln a, scale-independent matter.
function derivative(d: State, at: Background): State {
  const drag = 2 + at.slope, pull = 1.5 * at.source;
  return {
    linear: d.velocity, velocity: pull * d.linear - drag * d.velocity,
    second: d.secondVelocity, secondVelocity: pull * (d.second - d.linear * d.linear) - drag * d.secondVelocity,
  };
}

function advance(d: State, step: number, rate: State): State {
  return { linear: d.linear + step * rate.linear, velocity: d.velocity + step * rate.velocity,
    second: d.second + step * rate.second, secondVelocity: d.secondVelocity + step * rate.secondVelocity };
}

export function integrateGrowth(d: State, step: number, start: Background, mid: Background, end: Background) {
  const a = derivative(d, start);
  const b = derivative(advance(d, step / 2, a), mid);
  const c = derivative(advance(d, step / 2, b), mid);
  const e = derivative(advance(d, step, c), end);
  const sum = (key: keyof State) => d[key] + step / 6 * (a[key] + 2 * (b[key] + c[key]) + e[key]);
  return { linear: sum('linear'), velocity: sum('velocity'), second: sum('second'), secondVelocity: sum('secondVelocity') };
}
