import { broken } from '../../../core/result';
import { draw } from '../../../core/random/chain';
import archRaw from '../towns/architecture/records.json';
import { kelvinToCelsius, type Kelvin, type Metres } from './units';

export interface ArchitectureWaySummary {
  readonly id: string;
  readonly title: string;
  readonly clime: string;
  readonly years: readonly [number, number];
  readonly craft: number;
  readonly planKind: string;
  readonly roofForm: string;
  readonly wallName: string;
  readonly storeyRange: readonly [number, number];
  readonly storeyHeightM: Metres;
  readonly partyWall: boolean;
}

interface RawArchJson {
  id: string;
  title?: string;
  clime?: string;
  years?: readonly number[];
  craft?: number;
  plan?: { kind?: string; storeys?: readonly number[]; high?: number; party?: boolean };
  wall?: { name?: string };
  roof?: { form?: string };
}

function pair(two: readonly number[]): [number, number] {
  const [a, b] = two;
  return a !== undefined && b !== undefined && two.length === 2 ? [a, b] : broken(`a range has two ends, not ${two.length}`);
}

export const ARCHITECTURE_WAYS: readonly ArchitectureWaySummary[] = Object.values(archRaw as Record<string, RawArchJson>)
  .filter(entry => typeof entry.id === 'string')
  .sort((a, b) => a.id < b.id ? -1 : 1)
  .map(entry => ({
    id: entry.id,
    title: entry.title ?? entry.id,
    clime: entry.clime ?? 'shire',
    years: pair(entry.years ?? [1500, 1900]),
    craft: entry.craft ?? 0.5,
    planKind: entry.plan?.kind ?? 'house',
    roofForm: entry.roof?.form ?? 'gable',
    wallName: entry.wall?.name ?? 'rubble',
    storeyRange: pair(entry.plan?.storeys ?? [1, 2]),
    storeyHeightM: entry.plan?.high ?? 2.7,
    partyWall: entry.plan?.party ?? false,
  }));

export function selectArchitectureWay(
  craftLevel: number,
  temperatureK: Kelvin,
  rainMYr: number,
  isCoastal: boolean,
  seed: number,
): ArchitectureWaySummary {
  const tempC = kelvinToCelsius(temperatureK);
  const targetClime =
    tempC < 2
      ? 'arctic'
      : tempC < 9
        ? 'taiga'
        : rainMYr < 0.35
          ? 'desert'
          : rainMYr < 0.65 && tempC > 18
            ? 'dryhills'
            : rainMYr > 1.8 && tempC > 20
              ? 'monsoon'
              : tempC > 23
                ? 'tropic'
                : isCoastal
                  ? 'coast'
                  : 'shire';

  let best = ARCHITECTURE_WAYS[0]!;
  let bestScore = -Infinity;
  for (let i = 0; i < ARCHITECTURE_WAYS.length; i++) {
    const way = ARCHITECTURE_WAYS[i]!;
    const climeBonus = way.clime === targetClime ? 1.0 : 0.2;
    const craftDiff = Math.abs(way.craft - craftLevel);
    const score = climeBonus - 1.4 * craftDiff + 0.15 * draw(seed, 'arch.way.pick', i);
    if (score > bestScore) {
      bestScore = score;
      best = way;
    }
  }
  return best;
}
