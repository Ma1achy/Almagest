import { steps, YEAR_S } from '../../../universe/time/clock';
import { betweenNovaeS, novaeBetween } from '../../../universe/systems/stars/nova';
import { ownSeed, stars, type StarSystem } from '../../../universe/systems/record';
import { MOST_TOLD, overlaps, type Happening, type HappeningLaw, type Span, type Told } from './record';

// source: its shell shows from 15 years on (universe/systems/stars/nova.ts); the star itself fades within some 100 days, PRIOR.
const FADES = steps(100 * 86400);
export function novae(address: string, system: StarSystem): HappeningLaw {
  const fed = stars(system).flatMap(giver => { const dwarf = stars(system).find(b => b.id === giver.feeds?.to && b.compact?.kind === 'white dwarf'); return dwarf ? [{ giver, dwarf, rateKgS: giver.feeds!.rate, seed: ownSeed(system, dwarf) }] : []; });
  return {
    kind: 'nova', everyS: Math.min(Infinity, ...fed.map(f => betweenNovaeS(f.rateKgS))),
    between(span: Span): Told {
      const found: Happening[] = [], tooMany: Told['tooMany'][number][] = [];
      for (const { giver, dwarf, rateKgS, seed } of fed) {
        const list = novaeBetween(rateKgS, seed, span.from - FADES, span.to, MOST_TOLD + 1);
        if (list.length > MOST_TOLD) { tooMany.push({ kind: 'nova', about: Number(span.to - span.from) / 2 ** 32 / betweenNovaeS(rateKgS), what: `novae of ${dwarf.name}` }); continue; }
        for (const { number, at } of list) {
          const one: Happening = { id: `${address}/${dwarf.id}/nova/${number}`, kind: 'nova', label: `Nova of ${dwarf.name}`, start: at, peak: at, end: at + FADES, strength: rateKgS * betweenNovaeS(rateKgS), unit: 'kg', why: `what ${giver.name} let fall on it has caught fire, as each ${Math.round(betweenNovaeS(rateKgS) / YEAR_S)} years` };
          if (overlaps(one, span)) found.push(one);
        }
      }
      return { happenings: found, tooMany };
    },
  };
}
