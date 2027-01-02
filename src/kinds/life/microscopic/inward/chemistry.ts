import { LIQUID_RECORDS, type LiquidKind } from '../../../../core/physics/matter/solvents';
import { stuffById } from '../../../../core/physics/matter/substances/face';
import { formulaElements, STUFF_ATOMIC_MASS_U, STUFF_ELEMENTS, type ElementShares, type StuffElement } from '../../../../core/physics/matter/substances/tables/elements';
import type { Stuff } from '../../../../core/physics/matter/substances/tables/numbers';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import type { InwardShare, InwardStep, InwardSubject } from '../gives';

export interface MoleculeSpec {
  readonly name: string;
  readonly formula: string;
  readonly sizeM: number;
  readonly elements: readonly StuffElement[];
}

export interface InwardStuff {
  readonly id: string;
  readonly formula?: string;
  readonly elements: ElementShares;
  readonly density: { readonly value: number };
  readonly sound: { readonly speedMps: { readonly value: number } };
  readonly structure: { readonly grainM: { readonly known: true; readonly value: number } | { readonly known: false } };
}

const WATERY: ReadonlySet<LiquidKind> = new Set<LiquidKind>(['water', 'brine', 'ammonia-water']);
// source: Newton and Laplace, the speed of sound is the root of bulk modulus over density
export function liquidStuff(kind: LiquidKind): Result<InwardStuff, AnswerFault> {
  if (!WATERY.has(kind)) return failed({ kind: 'part-not-in-yet', what: `the way inward through liquid ${kind}` });
  const { id, baseDensityKgM3, bulkModulusPa } = LIQUID_RECORDS[kind];
  return succeeded({ id: `liquid ${id}`, formula: 'H2 O', elements: formulaElements('H2 O'), density: { value: baseDensityKgM3 },
    sound: { speedMps: { value: Math.sqrt(bulkModulusPa / baseDensityKgM3) } }, structure: { grainM: { known: false } } });
}

interface InwardSample {
  readonly address: string;
  readonly seed: number;
  readonly subject: InwardSubject;
  readonly stuffId: string;
  readonly stuff: InwardStuff;
  readonly temperatureK: number;
  readonly cause: string;
}

export interface InwardProfile extends InwardSample {
  readonly pressurePa: number;
  readonly solid: boolean;
  readonly medium: 'solid' | 'water' | 'air';
  readonly grainM: number;
  readonly fibreM: number;
  readonly cellM: number;
  readonly molecule: MoleculeSpec;
  readonly primaryElement: StuffElement;
  readonly grainShares: readonly InwardShare[];
  readonly elementShares: readonly InwardShare[];
  readonly microbesPerMl: number;
  readonly stepsOrder: readonly InwardStep[];
}

export interface ProfileSource extends InwardSample {
  readonly pressurePa?: number;
  readonly mineralShares?: Readonly<Record<string, number>>;
  readonly microbesPerMl?: number;
}

export function normalizeShares(entries: readonly InwardShare[]): readonly InwardShare[] {
  const positive = entries.filter(e => Number.isFinite(e.share) && e.share > 0);
  if (!positive.length) return [];
  const total = positive.reduce((sum, entry) => sum + entry.share, 0);
  const sorted = [...positive].sort((a, b) => b.share - a.share || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted.map(entry => ({ ...entry, share: entry.share / total }));
}

export function elementSharesFromTable(elements: ElementShares): readonly InwardShare[] {
  const raw: InwardShare[] = [];
  for (const symbol of STUFF_ELEMENTS) {
    const share = elements[symbol];
    if (share > 0) raw.push({ id: symbol, share });
  }
  return normalizeShares(raw);
}

export function dominantElementOf(shares: readonly InwardShare[], subject: InwardSubject): StuffElement {
  if (subject === 'leaf') {
    const hasMg = shares.find(s => s.id === 'Mg');
    if (hasMg) return 'Mg';
  }
  const top = shares[0]?.id as StuffElement | undefined;
  return top ?? 'Si';
}

export function subjectForStuff(stuff: InwardStuff & Partial<Pick<Stuff, 'kind'>>): InwardSubject {
  if (stuff.id.startsWith('liquid ')) return 'water';
  if (stuff.kind === 'alien') return 'alien';
  if (stuff.kind === 'plant') return stuff.id.includes('leaf') || stuff.id === 'moss' ? 'leaf' : 'wood';
  if (stuff.kind === 'wood') return 'wood';
  if (stuff.kind === 'animal') return stuff.id.includes('shell') || stuff.id.includes('cuticle') || stuff.id === 'chitin' ? 'shell' : 'skin';
  if (stuff.kind === 'metal') return 'metal';
  if (stuff.kind === 'ice') return 'ice';
  if (stuff.kind === 'soil') return 'soil';
  if (stuff.kind === 'mineral' || stuff.kind === 'rock' || stuff.kind === 'ceramic' || stuff.kind === 'asteroid') return 'rock';
  return 'rock';
}

export function subjectFromThingId(thingId: string): InwardSubject | undefined {
  const low = thingId.toLowerCase();
  if (low.includes('kiln') || low.includes('siloxane') || low.includes('alien')) return 'alien';
  if (low.includes('leaf') || low.includes('fern') || low.includes('moss') || low.includes('grass') || low.includes('bush')) return 'leaf';
  if (low.includes('tree') || low.includes('wood') || low.includes('bark') || low.includes('log') || low.includes('branch')) return 'wood';
  if (low.includes('water') || low.includes('pond') || low.includes('sea') || low.includes('drop') || low.includes('river')) return 'water';
  if (low.includes('ice') || low.includes('snow') || low.includes('frost')) return 'ice';
  if (low.includes('shell') || low.includes('chitin') || low.includes('coral') || low.includes('crab')) return 'shell';
  if (low.includes('skin') || low.includes('hide') || low.includes('creature') || low.includes('animal') || low.includes('flesh')) return 'skin';
  if (low.includes('metal') || low.includes('iron') || low.includes('steel') || low.includes('ore')) return 'metal';
  if (low.includes('soil') || low.includes('dirt') || low.includes('mud') || low.includes('silt')) return 'soil';
  if (low.includes('air') || low.includes('gas') || low.includes('cloud')) return 'air';
  if (low.includes('pebble') || low.includes('rock') || low.includes('stone') || low.includes('sand') || low.includes('boulder') || low.includes('quartz')) return 'rock';
  return undefined;
}

export function defaultStuffIdForSubject(subject: InwardSubject): string {
  switch (subject) {
    case 'leaf': return 'oak leaf';
    case 'wood': return 'green wood';
    case 'skin': return 'animal tissue';
    case 'shell': return 'calcite';
    case 'metal': return 'steel';
    case 'ice': return 'clear ice';
    case 'soil': return 'silt';
    case 'rock': return 'quartz';
    case 'water': return 'liquid water';
    case 'air': return 'n2 ice';
    case 'alien': return 'silicone gel';
  }
}

export function moleculeForProfile(subject: InwardSubject, stuff: InwardStuff): MoleculeSpec {
  if (subject === 'leaf') {
    // source: chlorophyll a porphyrin ring diameter ~1.5 nm with central Mg and phytol tail (~2.8 nm)
    return { name: 'Chlorophyll a', formula: 'C55 H72 O5 N4 Mg', sizeM: 1.5e-9, elements: ['Mg', 'N', 'C', 'O', 'H'] };
  }
  if (subject === 'wood') {
    // source: beta-1,4-glucan cellulose repeat unit (~1.03 nm cellobiose)
    return { name: 'Cellulose chain', formula: 'C6 H10 O5', sizeM: 1.03e-9, elements: ['C', 'O', 'H'] };
  }
  if (subject === 'skin') {
    // source: collagen/keratin polypeptide and phospholipid bilayer thickness ~4 nm
    return { name: 'Collagen peptide and water', formula: 'C44 H70 N12 O14 S', sizeM: 3.5e-9, elements: ['C', 'N', 'O', 'H', 'S'] };
  }
  if (subject === 'shell') {
    // source: calcite / aragonite CaCO3 unit cell (~0.50 nm)
    return { name: 'Calcium carbonate unit cell', formula: stuff.formula ?? 'Ca C O3', sizeM: 5.0e-10, elements: ['Ca', 'C', 'O'] };
  }
  if (subject === 'water') {
    // source: H2O kinetic diameter 0.275 nm and first hydration shell ~0.35 nm
    return { name: 'Water molecule', formula: 'H2 O', sizeM: 3.16e-10, elements: ['O', 'H'] };
  }
  if (subject === 'ice') {
    // source: hexagonal ice Ih unit cell a = 0.452 nm, c = 0.736 nm
    return { name: stuff.id === 'dry ice' ? 'Carbon dioxide crystal' : 'Ice crystal unit cell', formula: stuff.formula ?? 'H2 O', sizeM: 4.52e-10, elements: ['O', 'H'] };
  }
  if (subject === 'air') {
    // source: N2/O2 gas kinetic diameter ~0.364 nm
    return { name: 'Nitrogen and oxygen gas molecule', formula: stuff.formula ?? 'N2', sizeM: 3.64e-10, elements: ['N', 'O'] };
  }
  if (subject === 'metal') {
    // source: body/face-centred cubic metallic unit cell (~0.29-0.41 nm)
    return { name: `${stuff.id} lattice cell`, formula: stuff.formula ?? 'Fe', sizeM: 3.5e-10, elements: dominantElementsFromStuff(stuff) };
  }
  if (subject === 'alien') {
    // source: polydimethylsiloxane (siloxane) repeat unit ~0.64 nm
    return { name: `${stuff.id} chain unit`, formula: stuff.formula ?? 'C2 H6 Si O', sizeM: 6.4e-10, elements: dominantElementsFromStuff(stuff) };
  }
  // source: alpha-quartz unit cell a = 0.491 nm, c = 0.540 nm; silicate tetrahedron SiO4 ~0.33 nm
  return {
    name: `${stuff.id} crystal unit cell`,
    formula: stuff.formula ?? 'Si O2',
    sizeM: 4.91e-10,
    elements: dominantElementsFromStuff(stuff),
  };
}

function dominantElementsFromStuff(stuff: InwardStuff): readonly StuffElement[] {
  const shares = elementSharesFromTable(stuff.elements);
  return shares.slice(0, 4).map(s => s.id as StuffElement);
}

// source: Bar-On, Phillips & Milo (2018) ~20 fg C per bacterial cell; 1 g C/m2/yr over 10 m photic column ~ 5e4 cells/mL base
export function microbesPerMlFromYield(productionGM2Yr: number, temperatureK: number): number {
  if (!(productionGM2Yr > 0) || temperatureK < 255 || temperatureK > 400) return 0;
  const cellsPerM3 = (productionGM2Yr / 10) * 1e-3 / (2e-17);
  const thermalFactor = Math.max(0.05, Math.min(4, 2 ** ((temperatureK - 288) / 15)));
  return Math.max(100, Math.min(1e9, (cellsPerM3 * 1e-6) * 0.01 * thermalFactor));
}

export function buildInwardProfile(source: ProfileSource): InwardProfile {
  const { address, seed, subject, stuffId, stuff, temperatureK, pressurePa = 101325, mineralShares, microbesPerMl = 0, cause } = source;
  const solid = subject !== 'water' && subject !== 'air';
  const medium: 'solid' | 'water' | 'air' = subject === 'water' ? 'water' : subject === 'air' ? 'air' : 'solid';
  const grainM = stuff.structure.grainM.known
    ? stuff.structure.grainM.value
    : subject === 'water'
      ? 1.5e-3
      : subject === 'air'
        ? 1e-3
        : subject === 'leaf'
          ? 2e-3
          : subject === 'skin'
            ? 2e-4
            : 4e-4;

  const fibreM = subject === 'leaf'
    ? 1.57e-8
    : subject === 'wood'
      ? 3e-5
      : subject === 'skin'
        ? 1e-7
        : subject === 'shell'
          ? 5e-8
          : subject === 'soil'
            ? 2e-6
            : Math.min(grainM * 0.1, 2e-6);

  const cellM = subject === 'leaf'
    ? 3.8e-5
    : subject === 'wood'
      ? 2.5e-5
      : subject === 'skin'
        ? 3.0e-5
        : subject === 'water'
          ? 1.2e-6
          : subject === 'soil'
            ? 2.0e-6
            : subject === 'alien'
              ? 1.1e-5
              : 5e-7;

  const molecule = moleculeForProfile(subject, stuff);
  const rawElementShares = elementSharesFromTable(stuff.elements);
  const elementShares = subject === 'leaf' && !rawElementShares.some(s => s.id === 'Mg')
    // source: chlorophyll a accounts for ~0.25% leaf dry mass and carries central Mg (24.3/893.5)
    ? normalizeShares([...rawElementShares.map(s => ({ ...s, share: s.share * 0.999 })), { id: 'Mg', share: 0.001 }])
    : rawElementShares;
  const primaryElement = subject === 'leaf'
    ? 'Mg'
    : subject === 'water'
      ? 'H'
      : subject === 'alien'
        ? 'Si'
        : dominantElementOf(elementShares, subject);

  const grainShares = mineralShares && Object.keys(mineralShares).length > 0
    ? normalizeShares(Object.entries(mineralShares).map(([id, share]) => ({ id, share })))
    : [{ id: stuffId, share: 1 }];

  const stepsOrder: readonly InwardStep[] = subject === 'leaf' || subject === 'wood' || subject === 'skin' || subject === 'alien'
    ? ['grain', 'cell', 'fibre', 'molecule', 'atom', 'nucleus']
    : subject === 'water'
      ? ['grain', 'cell', 'molecule', 'atom', 'nucleus']
      : subject === 'air'
        ? ['grain', 'molecule', 'atom', 'nucleus']
        : ['grain', 'fibre', 'molecule', 'atom', 'nucleus'];

  return {
    address,
    seed,
    subject,
    stuffId,
    stuff,
    temperatureK,
    pressurePa,
    solid,
    medium,
    grainM,
    fibreM,
    cellM,
    molecule,
    primaryElement,
    grainShares,
    elementShares,
    microbesPerMl,
    stepsOrder,
    cause,
  };
}

export function resolveStuff(stuffId: string, address: string): Result<InwardStuff, AnswerFault> {
  const liquid = Object.values(LIQUID_RECORDS).find(({ id }) => stuffId === `liquid ${id}`);
  if (liquid) return liquidStuff(liquid.kind);
  const found = stuffById(stuffId);
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: `substance '${stuffId}'` });
  return succeeded(found.value);
}

export function atomicNumberShares(elementShares: readonly InwardShare[]): readonly InwardShare[] {
  const raw = elementShares.map(entry => {
    const massU = STUFF_ATOMIC_MASS_U[entry.id as StuffElement] ?? 16;
    return { id: entry.id, share: entry.share / massU };
  });
  return normalizeShares(raw);
}
