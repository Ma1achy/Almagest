import { cos, pow, sin } from '../../math/det';
type Linear = readonly [atEpoch: number, perCentury: number];
type Term = readonly [weights: readonly number[], sine: number, cosine: number, scalePower?: number];

export interface SphericalSeries {
  readonly argumentsDeg: readonly Linear[];
  readonly longitudeDeg: readonly Term[];
  readonly latitudeDeg: readonly Term[];
  readonly distanceKm: readonly Term[];
  readonly meanLongitudeDeg: Linear;
  readonly meanDistanceKm: number;
  readonly amplitudeScale: Linear;
}

function sum(terms: readonly Term[], angles: readonly number[], scale: number): number {
  return terms.reduce((total, [weights, sine, cosine, power = 0]) => {
    const argument = weights.reduce((angle, weight, i) => angle + weight * angles[i]!, 0);
    return total + pow(scale, power) * (sine * sin(argument) + cosine * cos(argument));
  }, 0);
}

export function sphericalSeriesAt(series: SphericalSeries, centuries: number, amplitudeCenturies = centuries) {
  const linear = ([epoch, rate]: Linear) => epoch + rate * centuries;
  const angles = series.argumentsDeg.map(value => (linear(value) % 360) * Math.PI / 180);
  const [scaleAtEpoch, scaleRate] = series.amplitudeScale;
  const amplitude = scaleAtEpoch + scaleRate * amplitudeCenturies;
  return {
    lonDeg: linear(series.meanLongitudeDeg) + sum(series.longitudeDeg, angles, amplitude),
    latDeg: sum(series.latitudeDeg, angles, amplitude),
    distance: series.meanDistanceKm + sum(series.distanceKm, angles, amplitude),
  };
}
