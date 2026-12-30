// source: simply supported beam under its own weight: moment rho g b t L^2 / 8 over section modulus b t^2 / 6 gives stress 3 rho g L^2 / (4 t)
export const selfSpanM = (pullPa: number, densityKgM3: number, gravityMs2: number, thickM: number): number =>
  Math.sqrt(4 * thickM * pullPa / (3 * densityKgM3 * gravityMs2));

// source: statics, the weight of a column on its foot is rho g h
export const selfHeightM = (pushPa: number, densityKgM3: number, gravityMs2: number): number => pushPa / (densityKgM3 * gravityMs2);
