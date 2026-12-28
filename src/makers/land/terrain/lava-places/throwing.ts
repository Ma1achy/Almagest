const THROWS = /^lava-(lake-(night|dusk|close)|fissure-dusk|ash-(dusk|night))$/;
export const throwing = (site: string): boolean => THROWS.test(site);
export const smoking = (site: string): boolean => THROWS.test(site) || site === 'lava-skylight-dusk';
