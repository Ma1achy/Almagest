import { faceOf } from '../../core/cube';
import type { V3 } from '../../core/sunlight';
import type { CauseChain, CauseStep } from '../../engine/bare-choice';
import { flatGround } from '../../engine/flat-cells';
import { SCREEN, type FlatScene } from '../../engine/flat-scene';
import { worldFor } from '../../engine/fields/near';
import { sunOver, tide } from '../../engine/body/grown';
import { surfaceOf } from '../../engine/body/system';
import { DEFAULT_DEPTH_BAR, gasAt } from '../../kinds/planet/giants/profile';
import { plateMotionMmYr, plateNode } from '../../kinds/planet/living/crust';
import { A, readAt } from '../../kinds/planet/living/globe';
import { hasPlants } from '../../kinds/planet/living/of-body';
import { nitrogen, wet, type Gases } from '../../kinds/planet/living/record';
import { samplePatch } from '../../kinds/planet/land/patch';
import { BIOMES, LIFE_LEVELS } from '../../kinds/planet/land/surface-fields';
import { crustOf } from '../../makers/land/history/crust';
import { worldKind } from '../../names/where';
import { AU, luminosity, stars, type Body, type StarSystem } from '../../universe/systems/record';

export type { CauseChain, CauseStep };

const SUN_W = 3.828e26;
const fmt = (x: number, digits = 3) => Number(x.toPrecision(digits)).toString();
const pct = (x: number) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;

function topGases(g: Gases): string {
  const rows: [string, number][] = [
    ['N2', nitrogen(g)], ['CO2', g.co2 ?? 0], ['O2', g.o2 ?? 0],
    ['CH4', g.ch4 ?? 0], ['H2', g.h2 ?? 0], ['He', g.he ?? 0], ['SO2', g.so2 ?? 0],
  ];
  return rows.filter(([, v]) => v >= 0.005).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${pct(v)}`).join(', ');
}

function pressureText(pa: number): string {
  if (!(pa > 0)) return 'none';
  if (pa >= 1e3) return `${fmt(pa / 1e5, 3)} bar`;
  return `${fmt(pa, 3)} Pa`;
}

function orbitAu(system: StarSystem, body: Body): number {
  if (body.kind === 'moon' && body.about) {
    const host = system.bodies.find(b => b.id === body.about);
    if (host?.orbit) return host.orbit.a / AU;
  }
  return (body.orbit?.a ?? AU) / AU;
}

export function causeChainAt(
  system: StarSystem,
  body: Body,
  dir: V3,
  options: { depthBar?: number; groundLevel?: number } = {},
): CauseChain {
  const lenD = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const up: V3 = [dir[0] / lenD, dir[1] / lenD, dir[2] / lenD];
  const latDeg = Math.asin(Math.max(-1, Math.min(1, up[2]))) * 180 / Math.PI;
  const lonDeg = Math.atan2(up[1], up[0]) * 180 / Math.PI;

  const sun = stars(system).sort((a, b) => luminosity(b) - luminosity(a))[0];
  const over = sunOver(system, body);
  const distAu = orbitAu(system, body);
  const tidalW = body.kind === 'moon' ? tide(system, body) : 0;
  const surface = surfaceOf(system, body);
  const mix = body.mix;
  const p = surface.planet;
  const isGas = !!p?.giant;
  const kind = worldKind(body);

  const starValue = [
    sun ? `${Math.round(sun.temperature)} K (${fmt(luminosity(sun) / SUN_W, 3)} Lsun)` : 'no star',
    `${fmt(distAu, 3)} AU`,
    `${fmt(over.flux, 3)} W/m²`,
    ...(tidalW > 0.01 ? [`tide ${fmt(tidalW, 3)} W/m²`] : []),
  ].join(', ');

  if (isGas && p) {
    const depth = options.depthBar ?? DEFAULT_DEPTH_BAR;
    const g = gasAt(p, up, depth);
    const waterNote = mix ? `bulk water ${pct(mix.water)}` : 'deep volatiles';
    const rockNote = mix
      ? `core iron ${pct(mix.iron)}, rock ${pct(mix.rock)} (no surface)`
      : 'no solid surface';
    const steps: CauseStep[] = [
      { stage: 'Star & distance', value: starValue, from: ['star', 'orbit'] },
      { stage: 'Warmth', value: `mean ${Math.round(body.warmth)} K, ${Math.round(g.warmthK)} K at ${fmt(g.depthBar, 3)} bar`, from: ['star & distance', 'depth'] },
      { stage: 'Air', value: `envelope ${mix ? pct(mix.gas) + ' mass, ' : ''}${topGases(p.gases)}`, from: ['mass', 'star & distance', 'warmth'] },
      { stage: 'Water', value: waterNote, from: ['star & distance', 'warmth'] },
      { stage: 'Rock', value: rockNote, from: ['star & distance', 'mass'] },
      { stage: 'Climate', value: `bands ${pct(g.bands)}, wind ${Math.round(g.windEastMS)} m/s, clouds ${fmt(g.cloudHeightKm, 3)} km`, from: ['warmth', 'air', 'spin'] },
      { stage: 'Soil', value: 'none (gas world)', from: ['rock'] },
      { stage: 'May grow', value: 'None (no solid surface)', from: ['warmth', 'air', 'water', 'rock'] },
    ];
    return { bodyId: body.id, bodyName: body.name, kind, latDeg, lonDeg, depthBar: g.depthBar, steps };
  }

  const land = surface.land;
  const w = land ? worldFor(land, body.radius) : undefined;
  const level = options.groundLevel ?? 0;
  let localT = body.warmth;
  let localSlope = 0;
  let localWater = 0;
  let localRain = 0;
  let localIce = 0;
  let localSoil = 0;
  let localHeat: number | undefined;
  let localCraters: number | undefined;
  let topMatter = 'rock';
  let biome = 'Bare rock';
  let life = 'None';
  let plateInfo = '';

  if (w) {
    const { face, u, v } = faceOf(up);
    const patches = 2 ** level;
    const i = Math.min(patches - 1, Math.max(0, Math.floor((u + 1) * patches / 2)));
    const j = Math.min(patches - 1, Math.max(0, Math.floor((v + 1) * patches / 2)));
    const side = 2;
    const patch = samplePatch(w, { face, level, i, j }, side);
    const lx = Math.min(side, Math.max(0, Math.round(((u + 1) * patches / 2 - i) * side)));
    const ly = Math.min(side, Math.max(0, Math.round(((v + 1) * patches / 2 - j) * side)));
    const idx = ly * (side + 1) + lx;

    localT = patch.warmthK?.[idx] ?? body.warmth;
    localSlope = patch.slope?.[idx] ?? 0;
    localWater = patch.waterDepthM?.[idx] ?? 0;
    localRain = patch.rainMYear?.[idx] ?? 0;
    localIce = patch.ice?.[idx] ?? 0;
    localSoil = patch.soil?.[idx] ?? 0;
    localHeat = patch.volcanicHeatWm2?.[idx];
    localCraters = patch.craterAge?.[idx];
    biome = BIOMES[patch.biome?.[idx] ?? 2] ?? 'Bare rock';
    life = LIFE_LEVELS[patch.life?.[idx] ?? 0] ?? 'None';

    if (patch.names.length > 0 && patch.shares.length > 0) {
      let bestK = 0, bestShare = -1;
      for (let k = 0; k < patch.names.length; k++) {
        const sh = patch.shares[idx * patch.names.length + k]!;
        if (sh > bestShare) { bestShare = sh; bestK = k; }
      }
      topMatter = `${patch.names[bestK]} ${pct(bestShare)}`;
    }
    if (w.living?.globe.crust) {
      const c = w.living.globe.crust;
      const pn = c.plate[plateNode(c.n, up)]!;
      const [pe, pnN] = plateMotionMmYr(c, body.radius, up);
      plateInfo = `plate ${pn} (${Math.round(Math.hypot(pe, pnN))} mm/yr)`;
    }
  }

  const airGases = p ? topGases(p.gases) : mix ? topGases(mix.gases) : '';
  const airValue = body.air > 0
    ? `${pressureText(body.air)}${airGases ? ', ' + airGases : ''}`
    : surface.air ? `${pressureText(surface.air.pressurePa)} deck` : 'none';

  const waterState = p && wet(p)
    ? `sea ${pct(p.water)}, depth ${fmt(localWater, 3)} m`
    : body.make === 'ice' || localIce > 0.3
      ? `ice ${pct(localIce || (mix?.water ?? 0.5))}`
      : mix && mix.water > 1e-4 ? `solid water ${pct(mix.water)} (dry surface)` : 'none';

  const minerals = mix ? crustOf(mix.layers.crust) : undefined;
  const topMineral = minerals
    ? Object.entries(minerals.minerals).sort((a, b) => b[1] - a[1])[0]?.[0]
    : undefined;
  const rockParts = [
    ...(mix ? [`Fe ${pct(mix.iron)}, rock ${pct(mix.rock)}`] : [body.make]),
    ...(topMineral ? [topMineral] : []),
    ...(plateInfo ? [plateInfo] : []),
    ...(localCraters !== undefined ? [`craters ${fmt(localCraters, 2)}/km²`] : []),
    ...(localHeat !== undefined ? [`heat ${fmt(localHeat, 3)} W/m²`] : []),
  ];

  let climateValue = 'none';
  if (w?.living) {
    const g = w.living.globe;
    const wind = Math.hypot(readAt(g.east, A, up), readAt(g.north, A, up));
    const cloud = Math.min(1, readAt(g.heaps, A, up) + readAt(g.decks, A, up) + readAt(g.high, A, up));
    climateValue = wet(w.living.planet)
      ? `rain ${fmt(localRain, 3)} m/yr, wind ${fmt(wind, 2)} m/s, clouds ${pct(cloud)}`
      : `dry wind ${fmt(wind, 2)} m/s, haze`;
  } else if (body.air > 50 || surface.air) {
    climateValue = body.make === 'cloud' ? 'dense cloud deck' : 'thin dust circulation';
  }

  const soilValue = `${topMatter}, loose ${pct(localSoil)}, slope ${fmt(localSlope, 2)}`;

  let lifeReason = '';
  if (life === 'None') {
    if (!(body.air > 611)) lifeReason = ' (no stable air)';
    else if (!p || !wet(p)) lifeReason = ' (no liquid sea)';
    else if (localT < 250) lifeReason = ' (too cold)';
    else if (localT > 395) lifeReason = ' (too hot)';
    else lifeReason = ' (barren)';
  } else if (p && hasPlants(p)) {
    lifeReason = ` (${biome}, O2 ${pct(p.gases.o2 ?? 0)})`;
  } else {
    lifeReason = ` (${biome}, liquid water)`;
  }

  const steps: CauseStep[] = [
    { stage: 'Star & distance', value: starValue, from: ['star', 'orbit'] },
    { stage: 'Warmth', value: `mean ${Math.round(body.warmth)} K, here ${Math.round(localT)} K`, from: ['star & distance', 'albedo', 'air'] },
    { stage: 'Air', value: airValue, from: ['mass', 'warmth', 'star & distance'] },
    { stage: 'Water', value: waterState, from: ['star & distance', 'warmth', 'air'] },
    { stage: 'Rock', value: rockParts.join(', '), from: ['star & distance', 'mass', 'age'] },
    { stage: 'Climate', value: climateValue, from: ['warmth', 'air', 'water', 'spin'] },
    { stage: 'Soil', value: soilValue, from: ['rock', 'climate', 'water'] },
    { stage: 'May grow', value: life + lifeReason, from: ['warmth', 'air', 'water', 'climate', 'soil'] },
  ];

  return { bodyId: body.id, bodyName: body.name, kind, latDeg, lonDeg, steps };
}

export function formatCauseLines(chain: CauseChain): string[] {
  const lat = `${Math.abs(chain.latDeg).toFixed(1)}°${chain.latDeg < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(chain.lonDeg).toFixed(1)}°${chain.lonDeg < 0 ? 'W' : 'E'}`;
  const head = `${chain.bodyName} (${chain.kind})   ${lat} ${lon}${chain.depthBar !== undefined ? `   ${fmt(chain.depthBar, 3)} bar` : ''}`;
  return [
    head,
    ...chain.steps.map(s => `${s.stage.padEnd(16)} ${s.value}   <- ${s.from.join(', ')}`),
  ];
}

export function drawCausePanel(out: FlatScene, size: { width: number; height: number }, chain: CauseChain) {
  const lines = formatCauseLines(chain);
  const dot = size.width >= 1100 && size.height >= 620 ? 2 : 1;
  const gap = 5 * dot, step = 12 * dot;
  const maxWidth = size.width - 4 * gap;
  const widths = lines.map(line => out.textWidth(line));
  const wide = Math.min(maxWidth, Math.max(...widths) * dot);
  const x = 2 * gap, y = Math.max(2 * gap, size.height - lines.length * step - 4 * gap);
  flatGround(out, wide + 2 * gap, lines.length * step + 2 * gap, x - gap, y - gap);
  lines.forEach((line, i) => {
    const scale = Math.min(dot, maxWidth / Math.max(1, widths[i]!));
    const colour = i === 0 ? 0xff80dfff : 0xfff7f3eb;
    out.text(SCREEN, [0, 0, 0], line, colour, x, y + i * step, scale);
  });
}
