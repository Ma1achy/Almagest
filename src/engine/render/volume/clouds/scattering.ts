import { fresnel } from '../../../../core/physics/light/fresnel.twin';
import { PAINT_UM } from '../../../../core/physics/matter/substances/paint';

const moments = new Map<number, { mean: number; reflected: number }>();

// source: van de Hulst, Light Scattering by Small Particles, geometric optics. Integrate over projected area, summing successive internal reflections as a complex geometric series.
function refraction(index: number) {
  const known = moments.get(index);
  if (known !== undefined) return known;
  // source: midpoint quadrature over 64 equal-area annuli, one cache entry per annulus of working space.
  const rings = 64;
  let sum = 0, surface = 0;
  for (let i = 0; i < rings; i++) {
    const sine = Math.sqrt((i + 0.5) / rings);
    const angle = Math.asin(sine), bent = Math.asin(sine / index);
    const reflected = fresnel(Math.cos(angle), index);
    surface += reflected;
    const through = 2 * (angle - bent), turn = Math.PI - 2 * bent;
    const series = (Math.cos(through) - reflected * Math.cos(through - turn))
      / (1 + reflected ** 2 - 2 * reflected * Math.cos(turn));
    sum += reflected * Math.cos(Math.PI - 2 * angle) + (1 - reflected) ** 2 * series;
  }
  const result = { mean: sum / rings, reflected: surface / rings };
  if (moments.size < rings) moments.set(index, result);
  return result;
}

// source: Lambertian incident field, 2 cos θ sin θ dθ = d(sin² θ), the same projected-area weights as the drop.
export const diffuseReflection = (index: number) => refraction(index).reflected;

// source: extinction paradox, equal diffracted and geometric power. Approximate the diffraction lobe by a cone to the first Airy minimum, sin θ = 1.22 λ/D.
export function dropMoment(index: number, radiusUm: number, wavelengthUm: number = PAINT_UM[1]) {
  const sine = Math.min(1, 1.22 * wavelengthUm / (2 * radiusUm));
  const diffraction = (1 + Math.sqrt(1 - sine * sine)) / 2;
  return (diffraction + refraction(index).mean) / 2;
}
