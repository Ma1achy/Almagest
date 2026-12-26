/** Power and heat before form (space-builders/src/budget.rs on cloud/space-stations 1352827d9). The makers read their areas here; tests hold them to it. */
const SIGMA = 5.670374419e-8;
/** m2 of cells that face the sun: they also fill the stores for the shaded share of each turn, 85 % there and back, and 12 % is left for age. */
export const cells = (powerW: number, sunWm2: number, shade: number, share: number) => powerW * (1 + shade / (1 - shade) / 0.85) / (sunWm2 * share * 0.88);
/** W/m2 that one face of a cooler sends out when it looks at surroundings of `sinkK`. */
export const sentOut = (kelvin: number, sinkK: number) => 0.9 * SIGMA * (kelvin ** 4 - sinkK ** 4);
/** m2 of plate; both faces shine. */
export const plate = (heatW: number, kelvin: number, sinkK: number) => heatW / (2 * sentOut(kelvin, sinkK));
