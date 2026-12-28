import { byName, draw } from '../../../../core/random/chain';
import { LAWS } from '../../alien/genomes/genome';
import { NEEDS, type LandName, type Needs as AlienNeeds } from '../../alien/vegetation/needs';
import { IDEAS } from '../../fauna/plans/records/ideas';
import { leafFor } from '../../../land/terrain-processes/patterns/biomes';
import { GUTS, quantity, tolerance, type SpeciesRecord } from '../record';
import {
  AT_HOME,
  FRESH_SALT,
  LAND_DEPTH,
  LOW_OXYGEN,
  SALT_TOLERANT,
  makeBodyFromParams,
  makeCoat,
  rainFromWet,
} from './common';

export function imaginedBases(worldSeed: number, gravityMS2: number, pressurePa: number, starTempK: number): SpeciesRecord[] {
  const out: SpeciesRecord[] = [];
  const leaf = leafFor(starTempK);
  const gEarth = Math.max(0.15, gravityMS2 / 9.81);
  const airBar = Math.max(0.05, pressurePa / 101325);

  for (const landName of Object.keys(NEEDS) as LandName[]) {
    const n: AlienNeeds = NEEDS[landName];
    const isFungi = landName === 'fungus';
    const isShore = Boolean(n.shore);
    const seed = byName(worldSeed, 'species', `alien:wild:${landName}`);
    const heightM = Math.max(0.4, (isFungi ? 14 : 9) * Math.pow(1 / gEarth, 0.45) * (0.7 + 0.6 * draw(seed, 'alien.h')));
    const coatRgb: [number, number, number] = [
      n.soil[0] * 0.6 + 0.1 * leaf[0],
      n.soil[1] * 0.6 + 0.18 * leaf[1],
      n.soil[2] * 0.6 + 0.08 * leaf[2],
    ];
    out.push({
      id: `base:imagined:wild:${landName}`,
      seed,
      name: `${landName} ${isFungi ? 'tower-fungus' : 'crown'}`,
      origin: 'imagined',
      baseDesign: { source: 'alien-wild', originalName: landName, diverged: false },
      role: isFungi ? 'decomposer' : 'producer',
      trophicLevel: isFungi ? 1.5 : 1,
      media: isShore ? AT_HOME.shore : AT_HOME.land,
      gut: GUTS[isFungi ? 'decomposer' : 'producer'],
      cladeId: `clade:imagined:${landName}`,
      parentId: 'clade:luca',
      divergedGyr: 2.8,
      extinctGyr: null,
      minEra: 'forest',
      regionHome: 0,
      dispersal: { seaCross: isShore ? 0.65 : 0.12, mountainCross: 0.25, rangeKm: 1600 },
      needs: {
        warmthC: tolerance(n.T[0], n.T[1], n.T[2], n.T[3], 'C'),
        coldestMonthC: tolerance(n.T[0] - 25, n.T[1] - 12, n.T[2] + 8, n.T[3] + 15, 'C'),
        warmestMonthC: tolerance(n.T[0], n.T[1] + 2, n.T[2] + 16, n.T[3] + 28, 'C'),
        rainMmYr: rainFromWet(0.5 * (n.T[1] + n.T[2]), 0.5 * (n.wet[1] + n.wet[2]), Math.max(0.12, 0.5 * (n.wet[2] - n.wet[1]))),
        lightShare: tolerance(0, 0.04, 1.0, 1.5, 'share'),
        soilShare: tolerance(0.01, 0.1, 1, 1, 'share'),
        saltPpt: landName === 'salina' ? tolerance(10, 28, 60, 120, 'g/kg') : isShore ? SALT_TOLERANT : FRESH_SALT,
        depthM: n.shore ? tolerance(n.shore[0] - 1, n.shore[1], n.shore[2], n.shore[3], 'm') : LAND_DEPTH,
        gravityMS2: tolerance(n.pull[0] * 9.81, n.pull[1] * 9.81, n.pull[2] * 9.81, n.pull[3] * 9.81, 'm/s2'),
        pressurePa: tolerance(n.air[0] * 101325, n.air[1] * 101325, n.air[2] * 101325, n.air[3] * 101325, 'Pa'),
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({
        massKg: Math.max(2, 120 * heightM ** 1.7),
        heightM,
        lengthM: heightM,
        canopyRadiusM: Math.max(0.5, heightM * 0.42),
        speedMS: 0,
        groupSize: 1,
        lai: isFungi ? 0.5 : 4.2,
        generationYr: 12,
        ectotherm: true,
      }),
      coat: makeCoat(`${landName} skin`, isFungi ? 'fungal-hide' : 'leaf-wall', 4, coatRgb, [landName, 'imagined']),
      parts: [{ name: 'frame', kind: isFungi ? 'stipe' : 'wall-stem', quantities: { heightM: quantity(heightM, 'm', 0.2, 100) }, tags: [landName] }],
      ways: { locomotion: 'sessile', diet: isFungi ? 'dead wood' : 'starlight', activity: 'day', social: 'group', shelter: 'root network', seasonal: 'evergreen' },
      causes: [n.why],
    });
  }

  for (const idea of IDEAS) {
    if (!idea.kept) continue;
    const isHunter = idea.role.includes('hunter');
    const isAir = idea.role.includes('flier');
    const worldNeed = NEEDS[idea.world];
    const seed = byName(worldSeed, 'species', `alien:plan:${idea.name}`);
    const trunkLen = idea.plan.axes[0]?.pieces.reduce((acc, p) => acc + p[0], 0) ?? 1.2;
    const massKg = Math.max(0.5, 42 * trunkLen ** 2.6 * (isAir ? 0.25 : 1));
    const speedMS = isAir ? LAWS.glide(massKg, gEarth, airBar) : LAWS.walk(Math.max(0.2, trunkLen * 0.6), gEarth, isHunter ? 0.7 : 0.4).v;
    out.push({
      id: `base:imagined:plan:${idea.name}`,
      seed,
      name: idea.name,
      origin: 'imagined',
      baseDesign: { source: 'alien-plan', originalName: idea.name, diverged: false },
      role: isHunter ? 'hunter' : 'eater',
      trophicLevel: isHunter ? 3 : 2,
      media: isAir ? AT_HOME.air : AT_HOME.land,
      gut: GUTS[isHunter ? 'hunter' : 'eater'],
      cladeId: `clade:imagined:${idea.world}-fauna`,
      parentId: 'clade:motile:land',
      divergedGyr: 3.4,
      extinctGyr: null,
      minEra: 'complex',
      regionHome: 0,
      dispersal: { seaCross: isAir ? 0.75 : 0.08, mountainCross: isAir ? 0.85 : 0.3, rangeKm: isAir ? 5000 : 1200 },
      needs: {
        warmthC: tolerance(worldNeed.T[0], worldNeed.T[1], worldNeed.T[2], worldNeed.T[3], 'C'),
        coldestMonthC: tolerance(worldNeed.T[0] - 25, worldNeed.T[1] - 12, worldNeed.T[2] + 8, worldNeed.T[3] + 15, 'C'),
        warmestMonthC: tolerance(worldNeed.T[0], worldNeed.T[1] + 2, worldNeed.T[2] + 16, worldNeed.T[3] + 28, 'C'),
        rainMmYr: tolerance(20, 120, 4500, 9000, 'mm/yr'),
        lightShare: tolerance(0, 0.02, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0.05, 1, 1, 'share'),
        saltPpt: FRESH_SALT,
        depthM: LAND_DEPTH,
        gravityMS2: tolerance(worldNeed.pull[0] * 9.81, worldNeed.pull[1] * 9.81, worldNeed.pull[2] * 9.81, worldNeed.pull[3] * 9.81, 'm/s2'),
        pressurePa: tolerance(worldNeed.air[0] * 101325, worldNeed.air[1] * 101325, worldNeed.air[2] * 101325, worldNeed.air[3] * 101325, 'Pa'),
        oxygenShare: tolerance(0.04, 0.12, 0.35, 0.5, 'share'),
      },
      body: makeBodyFromParams({
        massKg,
        heightM: Math.max(0.25, trunkLen * 0.85),
        lengthM: Math.max(0.35, trunkLen * 1.3),
        canopyRadiusM: trunkLen * 0.7,
        speedMS,
        groupSize: isHunter ? 1 : isAir ? 14 : 5,
        lai: 0,
        generationYr: Math.max(1, 2 * massKg ** 0.25),
        ectotherm: false,
      }),
      coat: makeCoat(`${idea.name} hide`, 'plan-skin', 5, [0.28, 0.24, 0.20], [idea.world, idea.role]),
      parts: idea.plan.axes.slice(0, 4).map(ax => ({
        name: ax.id,
        kind: ax.does,
        quantities: { lengthM: quantity(ax.pieces.reduce((a, p) => a + p[0], 0), 'm', 0.02, 40) },
        tags: [ax.does],
      })),
      ways: {
        locomotion: isAir ? 'moored glide' : 'plan gait',
        diet: idea.role,
        activity: idea.world === 'vesper' ? 'twilight' : 'day',
        social: isHunter ? 'solitary' : isAir ? 'group' : 'herd',
        shelter: idea.world,
        seasonal: 'active',
      },
      causes: [idea.line, idea.why],
    });
  }

  return out;
}
