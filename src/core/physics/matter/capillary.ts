interface Wick { readonly radiusM: number; readonly gravityMS2: number; readonly tensionNM: number; readonly densityKgM3: number }

// source: Jurin 1718, the height at which the weight of a wetting column balances the pull of its meniscus
export const capillaryRiseM = ({ radiusM, gravityMS2, tensionNM, densityKgM3 }: Wick) => 2 * tensionNM / (densityKgM3 * gravityMS2 * radiusM);
