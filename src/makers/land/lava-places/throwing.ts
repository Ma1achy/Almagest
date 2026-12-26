/** Lava places with melt in the air, and with smoke or ash over them, told without making them (shots.ts). */
const THROWS = /^lava-(lake-(night|dusk|close)|fissure-dusk|ash-(dusk|night))$/;
export const throwing = (site: string): boolean => THROWS.test(site);
export const smoking = (site: string): boolean => THROWS.test(site) || site === 'lava-skylight-dusk';
