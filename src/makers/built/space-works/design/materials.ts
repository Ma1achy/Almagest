import type { Atom, Inventory } from '../../../../universe/elements';
import { densityOf } from '../../../../core/physics/matter/substances/face';
import type { Kelvin, Pascals, Ratio } from '../units';

export type MaterialTier = 'known' | 'near' | 'imagined';

export interface StructuralMaterial {
  readonly id: string;
  readonly name: string;
  readonly tier: MaterialTier;
  readonly imagined: boolean;
  readonly workingStressPa: Pascals;
  readonly densityKgM3: number;
  readonly maxTempK: Kelvin;
  readonly shieldEffectiveness: Ratio;
  readonly minTechLevel: Ratio;
  readonly requiredAtoms: readonly Atom[];
  readonly joinStyles: readonly ('bolt' | 'weld' | 'spun' | 'grown')[];
  readonly brokenRule?: string;
}

// source: src/makers/built/made/rust/src/base/holds.rs STUFFS working stresses (<= 0.5 ultimate tensile); densities from src/core/physics/matter/substances/face.ts
export const STRUCTURAL_MATERIALS: readonly StructuralMaterial[] = [
  {
    id: 'basalt-slag-glass',
    name: 'spun basalt and slag glass',
    tier: 'known',
    imagined: false,
    workingStressPa: 9.0e7,
    densityKgM3: densityOf('basalt glass'),
    maxTempK: 1150,
    shieldEffectiveness: 0.95,
    minTechLevel: 0.15,
    requiredAtoms: ['Si', 'O'],
    joinStyles: ['weld', 'spun'],
  },
  {
    id: 'aluminium-alloy',
    name: 'aluminium alloy',
    tier: 'known',
    imagined: false,
    workingStressPa: 1.5e8,
    densityKgM3: densityOf('aluminium'),
    maxTempK: 480,
    shieldEffectiveness: 0.85,
    minTechLevel: 0.25,
    requiredAtoms: ['Al'],
    joinStyles: ['bolt', 'weld'],
  },
  {
    id: 'grown-chitin-shell',
    name: 'grown biocomposite shell',
    tier: 'known',
    imagined: false,
    workingStressPa: 2.5e8,
    densityKgM3: densityOf('chitin'),
    maxTempK: 390,
    shieldEffectiveness: 1.15,
    minTechLevel: 0.28,
    requiredAtoms: ['C', 'N', 'O', 'Ca'],
    joinStyles: ['grown', 'spun'],
  },
  {
    id: 'titanium-alloy',
    name: 'titanium alloy',
    tier: 'known',
    imagined: false,
    workingStressPa: 5.0e8,
    densityKgM3: densityOf('titanium'),
    maxTempK: 820,
    shieldEffectiveness: 0.8,
    minTechLevel: 0.35,
    requiredAtoms: ['Fe', 'Mg', 'Si'],
    joinStyles: ['bolt', 'weld'],
  },
  {
    id: 'structural-steel',
    name: 'high-strength steel',
    tier: 'known',
    imagined: false,
    workingStressPa: 6.0e8,
    densityKgM3: densityOf('steel'),
    maxTempK: 950,
    shieldEffectiveness: 0.78,
    minTechLevel: 0.18,
    requiredAtoms: ['Fe', 'C'],
    joinStyles: ['bolt', 'weld'],
  },
  {
    id: 'carbon-resin',
    name: 'carbon cable in resin',
    tier: 'known',
    imagined: false,
    workingStressPa: 1.2e9,
    densityKgM3: densityOf('carbon fibre'),
    maxTempK: 520,
    shieldEffectiveness: 1.05,
    minTechLevel: 0.45,
    requiredAtoms: ['C', 'H'],
    joinStyles: ['bolt', 'spun', 'grown'],
  },
  {
    id: 'aramid-polymer-yarn',
    name: 'high-modulus polymer yarn',
    tier: 'near',
    imagined: false,
    workingStressPa: 1.8e9,
    densityKgM3: densityOf('aramid'),
    maxTempK: 560,
    shieldEffectiveness: 1.1,
    minTechLevel: 0.56,
    requiredAtoms: ['C', 'N', 'H'],
    joinStyles: ['spun', 'bolt', 'grown'],
  },
  {
    id: 'long-carbon-nanotube',
    name: 'defect-free long carbon nanotube bundle',
    tier: 'imagined',
    imagined: true,
    workingStressPa: 2.5e10,
    densityKgM3: densityOf('carbon nanotube'),
    maxTempK: 1400,
    shieldEffectiveness: 1.05,
    minTechLevel: 0.78,
    requiredAtoms: ['C'],
    joinStyles: ['spun', 'grown'],
    brokenRule: 'macroscopic defect-free carbon nanotube cables retain 25 GPa working tensile stress over megametre lengths',
  },
  {
    id: 'hoopstuff',
    name: 'invented hoopstuff',
    tier: 'imagined',
    imagined: true,
    workingStressPa: 1.0e11,
    densityKgM3: densityOf('carbon'),
    maxTempK: 2200,
    shieldEffectiveness: 1.2,
    minTechLevel: 0.93,
    requiredAtoms: ['C', 'Si'],
    joinStyles: ['grown', 'spun', 'weld'],
    brokenRule: 'bond strength 100 GPa at 1600 kg/m3 exceeds known chemical lattice limits',
  },
];

// source: solar-neighbourhood heavy-element floor threshold per atom mass share in src/universe/elements.ts
const ELEMENT_FLOOR_MASS_SHARE = 1e-6;

export function elementsProvideAtoms(elements: Inventory | undefined, atoms: readonly Atom[]): boolean {
  if (!elements) return true;
  for (const atom of atoms) {
    if ((elements[atom] ?? 0) < ELEMENT_FLOOR_MASS_SHARE) return false;
  }
  return true;
}

export function availableMaterialsFor(
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
): readonly StructuralMaterial[] {
  const matching = STRUCTURAL_MATERIALS.filter(
    mat =>
      mat.minTechLevel <= techLevel &&
      (!mat.imagined || allowImagined) &&
      elementsProvideAtoms(elements, mat.requiredAtoms),
  );
  if (matching.length > 0) return matching;
  return [STRUCTURAL_MATERIALS[0]!];
}

export function specificStrengthOf(material: StructuralMaterial): number {
  return material.workingStressPa / material.densityKgM3;
}

export function findMaterialById(id: string): StructuralMaterial | undefined {
  return STRUCTURAL_MATERIALS.find(m => m.id === id);
}

export function bestMaterialForTension(
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
  preferredJoin?: 'bolt' | 'weld' | 'spun' | 'grown',
): StructuralMaterial {
  const pool = availableMaterialsFor(techLevel, elements, allowImagined);
  let best = pool[0]!;
  let bestScore = -1;
  for (const mat of pool) {
    const joinBonus = preferredJoin && mat.joinStyles.includes(preferredJoin) ? 1.15 : 1.0;
    const score = specificStrengthOf(mat) * joinBonus;
    if (score > bestScore) {
      bestScore = score;
      best = mat;
    }
  }
  return best;
}

export function materialForWorkingStress(
  neededStressPa: Pascals,
  densityLimitKgM3: number,
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
): StructuralMaterial | undefined {
  const pool = availableMaterialsFor(techLevel, elements, allowImagined);
  const candidates = pool
    .filter(m => m.workingStressPa >= neededStressPa && m.densityKgM3 <= densityLimitKgM3)
    .sort((a, b) => a.workingStressPa - b.workingStressPa);
  return candidates[0];
}
