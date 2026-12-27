import type { CameraState } from '../core/camera';
import { cellColour, flatGround, groundColour } from '../engine/flat-cells';
import { SCREEN, type FlatScene } from '../engine/flat-scene';
import type { Times } from '../session/flight-label';
import { webColour } from '../session/flight-marks';
import type { FlightRow } from './flight-scene';

export interface Reading extends Times {
  framesPerSecond: number;
  p99Ms: number;
  worstMs: number;
}

const white = 0xfff7f3eb, blue = 0xffffd792, gold = 0xff80dfff;
const captions: Record<string, string> = {
  seed: 'The worker finds a filament, a cluster, a void and a group.',
  'web cells': 'Each box is a cell delivered by the catalogue worker.',
  'tree levels': 'The colours show how the web divides into cells.',
  galaxies: 'Each mark is a galaxy. Brighter marks have more massive haloes.',
  'galaxy forms': 'Galaxy colours show their forms.',
  stars: 'The marks show stars in this galaxy.',
  'star cells': 'The white box encloses the tree. Colours show parents and children.',
  density: 'Density at the camera',
  dust: 'Dust at the camera',
  gas: 'Gas at the camera',
  orbits: 'The lines follow the orbits of the bodies.',
  zones: 'The lines mark the edges of the belts.',
  'star disc': 'The disc shows the size of the sun.',
  planet: 'The camera approaches the planet and circles it.',
  'ground levels': 'Each outlined patch is coloured by level.',
  height: 'Height above the reference sphere',
  warmth: 'Temperature at the surface',
  rain: 'Rainfall in a year',
  matter: 'The colours mix in the proportions of the surface materials.',
  'where things stand': 'Each mark shows where a thing stands.',
};

const ms = (x: number | null) => x === null ? 'not in yet' : x.toFixed(2) + ' ms';
interface Line { label: string; colour: number; next?: Line }

export function flightPanel(out: FlatScene, { width, height }: Pick<CameraState, 'width' | 'height'>,
  row: FlightRow, key: readonly Line[], previous?: Reading) {
  const { view, stage, late, lines, cellsByLevel, patchesByLevel } = row;
  const left: Line[] = [], right: Line[] = [];
  const title = (label: string, colour = white) => left.push({ label, colour });
  const metric = (label: string, colour = white) => right.push({ label, colour });
  title([stage, view].join('   /   '), gold);
  title(['Seed ' + row.seed, row.name, row.kind].filter(Boolean).join('   '));
  if (row.address) title(row.address, blue);
  if (row.loading) {
    const { worker, level, cell, madeMs, elapsedMs, galaxies } = row.loading;
    title(worker + '   Level ' + level + '   Cell ' + cell.join(' '));
    title(galaxies + ' galaxies in ' + ms(madeMs) + '   Total ' + ms(elapsedMs), blue);
  } else if (lines[3]) title(lines[3]);
  const reading = lines[1]!.replace(view === 'zones' ? 'Belt zones' : view, '').trim();
  if (reading) title(reading, blue);
  left.push(...key);
  for (const [kind, entry] of Object.entries(row.byKind)) title(kind + '   ' + entry.count, entry.colour);
  metric('Frame ' + row.frame + '   Late ' + late, late ? gold : blue);
  if (previous) {
    metric('Last chip ' + ms(previous.chipMs) + '   Page ' + ms(previous.pageMs));
    if (previous.framesPerSecond) {
      metric(previous.framesPerSecond.toFixed(1) + ' fps   Slowest 1% ' + ms(previous.p99Ms));
      metric('Worst ' + ms(previous.worstMs));
    }
  }
  else metric('Chip not in yet   Page not in yet');
  metric('galaxies drawn ' + row.galaxies + ', stand for ' + (row.standsFor ?? row.galaxies));
  metric('Stars ' + row.stars + '   Patches ' + row.patches + '   Things ' + row.things);
  const patches = Object.keys(patchesByLevel).length > 0;
  const table = Object.entries(patches ? patchesByLevel : cellsByLevel).sort(([a], [b]) => Number(a) - Number(b));
  const dotPx = width >= 1100 && height >= 620 ? 2 : 1;
  const half = (table.length + right.length + 3) * 12 * dotPx > height ? Math.ceil(table.length / 2) : table.length;
  const column = (at: number) => {
    const [level, count] = table[at]!;
    const colour = patches ? groundColour(Number(level)) : row.stars ? cellColour(Number(level)) : webColour(Number(level));
    return { label: level.padStart(3) + '    ' + count, colour };
  };
  if (table.length) metric(patches ? 'Level   Patches' : 'Level   Cells', blue);
  for (let i = 0; i < half; i++) right.push({ ...column(i), next: table[half+i] && column(half+i) });
  let line = captions[view]!;
  if (view === 'density' && !row.stars) line = 'Matter density at the camera';
  if (reading === 'not in yet' || view === 'where things stand' && !row.things) line = view + '   not in yet';
  const dot = Math.min(dotPx, height / (13 * (Math.max(left.length, right.length) + 3)));
  const gap = 5 * dot, step = 12 * dot;
  const block = (items: Line[], end: boolean, foot = false) => {
    const max = foot ? width - 4 * gap : width / 2 - 4 * gap;
    const columnDots = Math.max(...items.filter(item => item.next).map(item => out.textWidth(item.label + '    ')));
    const sizes = items.map(({ label, next }) => next ? columnDots + out.textWidth(next.label) : out.textWidth(label));
    const wide = Math.min(max, Math.max(...sizes) * dot);
    const x = end ? width - wide - 2 * gap : 2 * gap;
    const y = foot ? height - step - 2 * gap : 2 * gap;
    flatGround(out, wide + 2 * gap, items.length * step + 2 * gap, x - gap, y - gap);
    items.forEach(({ label, colour, next }, i) => {
      const size = Math.min(dot, max / sizes[i]!);
      out.text(SCREEN, [0, 0, 0], label, colour, x, y + i * step, size);
      if (next) out.text(SCREEN, [0, 0, 0], next.label, next.colour, x + columnDots * size, y + i * step, size);
    });
  };
  block(left, false);
  block(right, true);
  block([{ label: line, colour: white }], false, true);
}
