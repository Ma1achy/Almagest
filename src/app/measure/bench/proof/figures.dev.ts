import { PC_PER_KPC, UNIVERSE_CELL_PC } from '../../../../core/physics/frames/coordinates';
import { USUAL_UNIVERSE } from '../../../../core/random/universe';
import { CELLS, faceOf, STORE } from '../../../../core/math/geometry/cube';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../../makers/cosmos/galaxy/types';
import { vtCellIndex, vtCellSize } from '../../../../universe/web/lattice';
import { keyOf } from '../../../../universe/catalogue';
import { between } from '../../../../universe/sky';
import { path } from '../../../../universe/systems/orbits/orbit';
import { AU } from '../../../../universe/systems/record';
import { distanceMpc, lightYears, radiusMpc } from './catalogue.dev';
import { floatBits } from './bits.dev';
import type { Measurements } from './tables.dev';
import { groundDirection, groundLevel, pageLevel, type Visit } from './visit.dev';

const pale = '#e9f0f6', muted = '#a3b8cc', grid = '#34485c', amber = '#ffbc66', blue = '#75d9ea';
const n = (x: number) => +x.toFixed(3);
const text = (x: number, y: number, line: string, colour = muted, size = 14) =>
  `<text x="${x}" y="${y}" fill="${colour}" font-size="${size}">${line}</text>`;
const circle = (x: number, y: number, r: number, fill: string, stroke = 'none') =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" stroke="${stroke}"/>`;
const cross = (x: number, y: number, r: number, colour: string) =>
  `<path d="M${n(x - r)} ${n(y)}h${2 * r}M${n(x)} ${n(y - r)}v${2 * r}" stroke="${colour}"/>`;
const square = (x: number, y: number, size: number, stroke = grid) =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" stroke="${stroke}" fill="none"/>`;
const panel = (title: string, lead: string, marks: string[]) => [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 620" width="1024" height="620" font-family="sans-serif">',
  '<rect width="1024" height="620" fill="#0b1623"/>',
  text(36, 45, title, pale, 26), text(36, 73, lead), ...marks, '</svg>', '',
].join('\n');

function routes({ visits, home, cone }: Measurements) {
  const marks = [];
  const x = (ly: number) => 190 + 95 * (Math.log10(ly) - 7);
  for (let i = 7; i <= 15; i++) {
    const left = x(10 ** i);
    marks.push(`<path d="M${left} 120v340" stroke="${grid}"/>`, text(left - 10, 488, '10^' + i));
  }
  const labels = ['A    +X', 'B    −X, +Y', 'C    +X, −Y, +Z', 'R    Seeded', 'Sky    From HOME'];
  const groups = ['A', 'B', 'C', 'R', 'CONE'];
  groups.forEach((group, i) => {
    const y = 150 + i * 70;
    marks.push(text(36, y + 5, labels[i]!, pale, 15), `<path d="M190 ${y}h760" stroke="${grid}"/>`);
    const points = visits.filter(v => v.stop.id.replace(/\d+$/, '') === group);
    for (const v of points) {
      const left = x(lightYears(distanceMpc(home, v.record.place)));
      marks.push(circle(left, y, 5, i < 3 ? blue : amber), text(n(left - 7), y - 14, v.stop.id, pale, 12));
    }
  });
  const far = Math.max(...visits.map(v => lightYears(distanceMpc(home, v.record.place))));
  marks.push(text(190, 516, 'Distance from HOME in light years, logarithmic scale'),
    text(36, 559, `Most distant visit     ${far.toExponential(4)} light years`, blue, 17),
    text(36, 586, `Past light cone     ${cone.counts.galaxies} galaxies projected from HOME. The picked galaxy was ${n(cone.distanceMpc)} Mpc away.`, amber, 16));
  return panel('01    From HOME into the catalogue',
    `Seed ${USUAL_UNIVERSE}     /     ${visits.length} visits including HOME     /     Each dot marks a galaxy visited twice at the same cosmic time.`, marks);
}

function roots(home: Visit, far: Visit) {
  const marks = [];
  const side = 418, pixelsPerMpc = side / (2 * radiusMpc);
  const sizeScale = 50;
  for (const [i, v] of [home, far].entries()) {
    const left = 40 + i * 506, cx = left + side / 2, cy = 127 + side / 2;
    marks.push(text(left, 111, `${v.stop.id}     /     ${v.galaxies.length} galaxies within ${radiusMpc} Mpc`, pale, 17), square(left, 127, side));
    for (const r of v.galaxies) {
      const [dx, dy] = between(v.record.place, r.place);
      const x = cx + dx * pixelsPerMpc, y = cy - dy * pixelsPerMpc;
      const radiusMpc = r.galaxy.radius * PC_PER_KPC / UNIVERSE_CELL_PC;
      marks.push(circle(x, y, sizeScale * radiusMpc * pixelsPerMpc, 'none', blue), cross(x, y, 2, pale));
    }
    marks.push(cross(cx, cy, 8, amber), text(left, 575, `${keyOf(v.record.address)}     /     Half-light radius ${n(v.record.galaxy.radius)} kpc`, amber));
  }
  return panel('02    Galaxy centres and sizes',
    `XY projection     /     Crosses mark centres. Circles enlarge half-light radii ${sizeScale} times. Gold marks the galaxy visited.`, marks);
}

function starField(v: Visit) {
  const marks = [];
  const side = 420, top = 126, left = 40, right = 553;
  const [level, ix, iy, iz] = v.star.in;
  const half = Math.max(2, v.record.galaxy.radius / v.kpcPerUnit * 1.1);
  const wide = side / (2 * half), x = (u: number) => left + (half + u) * wide, y = (u: number) => top + (half - u) * wide;
  marks.push(square(left, top, side), text(left, 108, `Central ${n(2 * half * v.kpcPerUnit)} kpc in the galaxy plane`, pale, 16));
  const stride = Math.ceil(v.baseCount / 2500);
  for (let i = 0; i < v.baseCount; i += stride) {
    const offset = i * RADIATIVE_SPLAT_3D_FLOATS;
    const u = v.baseStars[offset]!, w = v.baseStars[offset + 1]!;
    if (Math.abs(u) < half && Math.abs(w) < half) marks.push(circle(x(u), y(w), 0.9, muted));
  }
  marks.push(cross(x(0), y(0), 7, amber), circle(x(0), y(0), wide * v.record.galaxy.radius / v.kpcPerUnit, 'none', amber));
  for (let l = 1; l <= level; l++) {
    const edge = vtCellSize(l);
    const u = vtCellIndex(v.star.at[0], l) * edge, w = (vtCellIndex(v.star.at[1], l) + 1) * edge;
    marks.push(square(x(u), y(w), edge * wide, blue));
  }
  marks.push(text(left, 574, `Every ${stride}th base point in range. Gold marks centre and size.`),
    text(left, 598, `Blue squares follow the star from level 1 to ${level}.`, blue),
    text(right, 108, `Level ${level}    /    z index ${iz}    /    ${n(v.edgePc)} pc per cell`, pale, 16));
  const edge = vtCellSize(level), step = side / 3;
  const east = (u: number) => right + (u / edge - ix + 1) * step;
  const north = (u: number) => top + (iy + 2 - u / edge) * step;
  for (const cell of v.cells) {
    const [, i, j] = cell.cell;
    marks.push(square(east(i * edge), north((j + 1) * edge), step));
    for (const s of cell.stars) marks.push(circle(east(s.at[0]), north(s.at[1]), 1.55, pale));
  }
  marks.push(square(right + step, top + step, step, blue), circle(east(v.star.at[0]), north(v.star.at[1]), 6, amber),
    text(right, 574, `${v.cells[4]!.stars.length} stars in the central cell at (${ix}, ${iy}, ${iz})`),
    text(right, 598, `Visited star     ${v.star.seed}     /     rank ${v.star.in[4]}`, amber));
  return panel('03    From the galaxy to one star', `Galaxy ${keyOf(v.record.address)}     /     ${v.record.galaxy.kind}     /     Star positions in the local XY plane`, marks);
}

function orbits(v: Visit) {
  const { positionsM, system, planet } = v;
  const marks = [];
  const planets = system.bodies.filter(b => b.kind === 'planet');
  const paths = planets.map(b => {
    const center = positionsM[b.about!]!;
    const points = path(system, b.about, b.orbit!).map(([x, y]) => [x + center[0], y + center[1]] as const);
    return { points, b };
  });
  const full = Math.max(...paths.flatMap(p => p.points.map(([x, y]) => Math.hypot(x, y))));
  const star = positionsM[planet.about!]!;
  const side = 410;
  for (const zoom of [false, true]) {
    const left = zoom ? 552 : 43, top = 130;
    const [cx, cy] = zoom ? star : [0, 0];
    const extent = zoom ? planet.orbit!.a * (1 + planet.orbit!.e) : full;
    const ratio = side * 0.46 / extent;
    const project = (x: number, y: number) => [n(left + side / 2 + (x - cx) * ratio), n(top + side / 2 - (y - cy) * ratio)] as const;
    const title = zoom ? 'Around ' + planet.about : 'Planet orbits';
    marks.push(text(left, 110, `${title}    /    ${n(side / ratio / AU)} AU across`, pale, 17), square(left, top, side));
    marks.push(`<clipPath id="panel${Number(zoom)}">${square(left, top, side)}</clipPath><g clip-path="url(#panel${Number(zoom)})">`);
    for (const { points, b } of paths) {
      const line = points.map(([x, y]) => project(x, y).join(',')).join(' ');
      marks.push(`<polyline points="${line}" stroke="${b.id === planet.id ? amber : grid}" fill="none"/>`);
    }
    for (const b of system.bodies) {
      if (b.kind !== 'star' && b.kind !== 'planet') continue;
      const [x, y] = positionsM[b.id]!;
      marks.push(circle(...project(x, y), b.kind === 'star' ? 5 : 3, b.kind === 'star' ? pale : blue));
    }
    marks.push(circle(...project(positionsM[planet.id]![0], positionsM[planet.id]![1]), 5, amber), '</g>');
  }
  marks.push(text(43, 570, 'White stars and blue planets at clock zero. Points show positions only.'),
    text(43, 595, `Planet ${planet.id}     /     ${planet.make}     /     Orbital semimajor axis ${n(planet.orbit!.a / AU)} AU     /     Radius ${planet.radius} m`, amber, 16));
  return panel('04    A planetary system', `Star ${v.star.seed}     /     ${system.bodies.length} bodies including ${planets.length} planets     /     XY projection`, marks);
}

function ground(v: Visit) {
  const page = v.page!;
  const marks = [];
  const { face, u, v: vertical } = faceOf(groundDirection);
  const level = pageLevel;
  const coord = (a: number) => (a + 1) * 2 ** (level - 1);
  const local = (a: number) => (coord(a) - Math.floor(coord(a))) * CELLS;
  const east = local(u), north = local(vertical);
  const left = 40, top = 140, pixel = 6;
  const heights = Array.from({ length: CELLS + 1 }, (_, j) => Array.from({ length: CELLS + 1 }, (_, i) =>
    page.midM + page.height[2 * ((j + 1) * STORE + i + 1)]!));
  const low = Math.min(...heights.flat()), high = Math.max(...heights.flat());
  const line = heights[Math.round(north)]!;
  marks.push(text(left, 113, `Height on cube face ${face}, level ${level}`, pale, 17));
  const levels = Array.from({ length: 32 }, () => '');
  for (const [j, row] of heights.entries()) for (const [i, h] of row.entries()) {
    const k = high === low ? 0 : Math.round(31 * (h - low) / (high - low));
    levels[k] += `M${left + pixel * i} ${top + pixel * (CELLS - j)}h${pixel}v${pixel}h-${pixel}Z`;
  }
  levels.forEach((d, k) => {
    if (d) marks.push(`<path d="${d}" fill="hsl(194,45%,${n(15 + 70 * k / 31)}%)"/>`);
  });
  const x = left + pixel * (east + 0.5), y = top + pixel * (CELLS - north + 0.5);
  marks.push(cross(x, y, 11, amber), circle(x, y, 6, 'none', amber),
    text(left, 560, `Dark to light     ${n(low)} to ${n(high)} m`),
    text(517, 113, 'Profile along the nearest row of nodes', pale, 17));
  const points = line.map((h, i) => {
    const share = high === low ? 0.5 : (h - low) / (high - low);
    return `${517 + 7 * i},${n(487 - share * 310)}`;
  });
  marks.push(`<path d="M517 177h448M517 487h448" stroke="${grid}"/>`,
    text(517, 163, n(high) + ' m'), text(517, 508, n(low) + ' m'),
    `<polyline points="${points.join(' ')}" stroke="${blue}" stroke-width="2" fill="none"/>`,
    `<path d="M${n(517 + 7 * east)} 177v310" stroke="${amber}" stroke-dasharray="4 3"/>`,
    text(517, 560, `Ground at the mark, level ${groundLevel}     ${v.heightM.toFixed(6)} m`, amber, 16),
    text(517, 586, `Both visits returned 0x${floatBits(v.heightM)}`));
  return panel('05    Ground on planet ' + v.planet.id,
    `World seed ${v.worldSeed}     /     Direction (${groundDirection.join(', ')})     /     Heights above the reference sphere`, marks);
}

export function figures(results: Measurements) {
  const far = results.visits.find(v => v.stop.id === 'CONE')!;
  const home = results.visits.find(v => v.stop.id === 'HOME')!;
  return {
    'scale-1-universe.svg': routes(results),
    'scale-2-galaxies.svg': roots(home, far),
    'scale-3-star-cells.svg': starField(far),
    'scale-4-system.svg': orbits(far),
    'scale-5-planet-ground.svg': ground(far),
  };
}
