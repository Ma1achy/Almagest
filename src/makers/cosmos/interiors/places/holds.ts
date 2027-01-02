export interface Holder { readonly name: string; readonly mostK: number; readonly mostPa: number }

export const HOLDERS: readonly Holder[] = [
  // source: titanium crewed hulls are rated for the deepest sea, about 1.1e8 Pa; titanium loses strength near 800 K. ESTIMATE.
  { name: 'a crewed hull of titanium', mostK: 800, mostPa: 1.2e8 },
  // source: thick walled sphere collapse 2 σ ln(r_o / r_i) with σ of maraging steel about 2 GPa; steel melts near 1700 K. ESTIMATE.
  { name: 'a thick instrument sphere of steel', mostK: 1700, mostPa: 2e9 },
  // source: tungsten melts at 3695 K (CRC Handbook); solid bodies without a void have been held near 4e11 Pa in diamond anvils.
  { name: 'a solid slug of tungsten', mostK: 3695, mostPa: 4e11 },
  // source: Cedillos-Barraza et al. 2016 Sci. Rep. 6, 37962, Ta-Hf carbide melts near 4230 K, the highest of any solid known.
  { name: 'hafnium tantalum carbide', mostK: 4230, mostPa: 4e11 },
];

export const holdersAt = (pressurePa: number, warmthK: number): readonly Holder[] =>
  HOLDERS.filter(holder => warmthK < holder.mostK && pressurePa < holder.mostPa);

export const nothingHolds = (pressurePa: number, warmthK: number) => holdersAt(pressurePa, warmthK).length === 0;

// source: Draper 1847, solids and gases begin to glow visibly near 798 K; Wien's displacement, b = 2.897771955e-3 m K.
export const glowOf = (warmthK: number) => ({ seen: warmthK >= 798, peakM: 2.897771955e-3 / warmthK });
