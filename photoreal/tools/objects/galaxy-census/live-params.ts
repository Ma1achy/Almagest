// Census galaxies as parameters of the live renderer, for live.mjs.
import { censusGalaxy } from '../../../src/photometric/surprise';
const wishes = [
  { name: 'spiral', seed: 4, wish: { logStars: [10.5, 10.9], kinds: ['spiral', 'barred spiral'] } },
  { name: 'dwarf', seed: 8, wish: { logStars: [8.5, 9], kinds: ['irregular'] } },
  { name: 'elliptical', seed: 3, wish: { logStars: [10.8, 11.3], kinds: ['elliptical'] } },
  { name: 'early', seed: 5, wish: { back: 10, logStars: [9.8, 10.5], kinds: ['clumpy'] } },
] as const;
console.log(JSON.stringify(wishes.map(w => {
  let s = w.seed;
  const r = () => (s = (s * 16807 + 11) % 2147483647) / 2147483647, x = censusGalaxy(r, 'true', structuredClone(w.wish) as never);
  return { name: w.name, params: x.params, kpc: x.galaxy.radius, sfr: x.galaxy.sfr, stars: x.galaxy.stars, light: x.galaxy.light };
})));
