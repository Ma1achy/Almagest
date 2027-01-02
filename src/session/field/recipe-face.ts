import { failed, succeeded, type Result } from '../../core/result';
import type { Face, UniverseAsked } from '../../universe/address/faces';
import { commonIn, COSMIC_KEYS, COSMIC_LAWS, cosmicSystemKey, KINDS, LAW_KEYS, sameCosmology, type Common, type OrderedLaw } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import { FieldSource } from '../../search/field/site';
import { plugs } from '../plug/cards';
import type { VerbAsk, VerbFault } from '../plug/contract';
import type { Recipe, RecipeRow } from '../plug/gives';
import { valueOf } from '../plug/register';

function recipeRows(how: Common): RecipeRow[] {
  const rows: RecipeRow[] = [];
  const seen = new Set<string>();
  let nextOrder = 100;
  for (const plug of plugs) {
    for (const [key, law] of Object.entries(plug.laws ?? {}).sort(([, a], [, b]) => a.order - b.order)) {
      seen.add(key);
      rows.push({ system: plug.id, id: key, law, value: valueOf(plug, key, how) });
    }
    if (plug.id === 'cosmos') {
      for (const key of COSMIC_KEYS) {
        const id = cosmicSystemKey(key);
        if (seen.has(id) || plug.causes?.[key]) continue;
        seen.add(id);
        const law: OrderedLaw = { ...COSMIC_LAWS[key], order: nextOrder++ };
        rows.push({ system: plug.id, id, law, value: how.systems?.[id] ?? law.usual });
      }
    }
    for (const [key, cause] of Object.entries(plug.causes ?? {})) {
      const id = plug.id + '.' + key;
      if (seen.has(id)) continue;
      seen.add(id);
      const law: OrderedLaw = { none: () => null, ...cause, order: nextOrder++ };
      rows.push({ system: plug.id, id, law, value: valueOf(plug, key, how) });
    }
  }
  return rows;
}

export function recipeFace(universe: UniverseAsked): Face<Recipe> {
  const rows = recipeRows(universe.how);
  return { of: async () => succeeded({ rows }) };
}

function summaryOf(targetSeed: number, targetHow: Common) {
  const source = new FieldSource(targetSeed, targetHow), cosmos = cosmologyIn(targetHow);
  return {
    seed: targetSeed,
    how: targetHow,
    numbers: cosmos.numbers,
    ageGyr: cosmos.ageGyr(0),
    hubbleKmSPerMpc: cosmos.hubbleKmSPerMpc,
    etaNowMpc: source.etaMpc,
    growthToday: source.growth,
    comovingMpcAtZ1: cosmos.comovingMpc(1),
    growthAtZ1: cosmos.growth(1),
    sigma1e12: cosmos.sigmaMassSolar(1e12),
    haloes1e12PerDexMpc3: cosmos.haloesPerDexMpc3(12, 0),
  };
}

export function recipeAsked({ args, flags, seed, how }: Pick<VerbAsk, 'args' | 'flags' | 'seed' | 'how'>): Result<object, VerbFault> {
  const action = args[0] ?? 'show';
  if (action === 'show') {
    const rows = recipeRows(how).map(({ system, id, law, value }) => ({ system, id, name: law.name, unit: law.unit, value }));
    return succeeded({ ...summaryOf(seed, how), rows });
  }
  if (action !== 'compare') return failed({ kind: 'usage', say: 'Use recipe show or recipe compare [seed] --change cosmos.hubbleOver100=0.74' });
  const targetSeed = args[1] !== undefined ? Number(args[1]) : seed;
  if (!Number.isInteger(targetSeed) || targetSeed < 1) return failed({ kind: 'usage', say: 'Give a positive whole universe seed' });
  const given = (flags.change ?? '').split(',').filter(Boolean).map(part => {
    const at = part.indexOf('=');
    return [part.slice(0, at).trim(), Number(part.slice(at + 1))] as const;
  });
  const own = new Set<string>([...KINDS, ...LAW_KEYS]);
  const bad = given.find(([key, value]) => !key || !Number.isFinite(value) || !own.has(key) && !key.includes('.'));
  if (bad) return failed({ kind: 'usage', say: `Check --change ${bad[0]}. Use key=number, as cosmos.hubbleOver100=0.74` });
  const systems: Record<string, number> = { ...how.systems };
  const top: Record<string, number> = {};
  for (const [key, value] of given) {
    if (own.has(key)) top[key] = value;
    else systems[key] = value;
  }
  const otherHow = commonIn({ ...how, ...top, systems });
  return succeeded({
    seed: targetSeed,
    sameCosmology: sameCosmology(how, otherHow),
    base: summaryOf(targetSeed, how),
    other: summaryOf(targetSeed, otherHow),
  });
}
