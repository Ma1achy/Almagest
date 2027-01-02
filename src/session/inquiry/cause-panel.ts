import type { CauseChain } from '../../engine/render/frame/choice';
import { flatGround } from '../../engine/render/debug-picture/cells';
import { SCREEN, type FlatScene } from '../../engine/render/debug-picture/scene';
import type { FactStep, Facts } from './gives';

const fmt = (x: number, digits = 3) => Number(x.toPrecision(digits)).toString();

export function formatCauseLines(chain: CauseChain): string[] {
  const lat = `${Math.abs(chain.latDeg).toFixed(1)}°${chain.latDeg < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(chain.lonDeg).toFixed(1)}°${chain.lonDeg < 0 ? 'W' : 'E'}`;
  const head = `${chain.bodyName} (${chain.kind})   ${lat} ${lon}${chain.depthBar !== undefined ? `   ${fmt(chain.depthBar, 3)} bar` : ''}`;
  return [
    head,
    ...chain.steps.map(s => `${s.stage.padEnd(16)} ${s.value}   <- ${s.from.join(', ')}`),
  ];
}

type FactPanel = Pick<Facts, 'name'> & { readonly steps: readonly FactStep[] };

export function formatFactLines({ name, steps }: FactPanel): string[] {
  return [name.full, ...steps.map(({ stage, value, moment, numbers, from, reasons }) => [
    `${stage}   ${value}   ${moment} ticks`,
    ...numbers.map(({ what, value, unit }) => `${what} ${fmt(value)} ${unit}`),
    ...reasons, ...from.length ? ['From ' + from.join(', ')] : [],
  ].join('   '))];
}

export function drawCausePanel(out: FlatScene, size: { width: number; height: number }, chain: CauseChain) {
  drawLines(out, size, formatCauseLines(chain));
}

export function drawFactPanel(out: FlatScene, size: { width: number; height: number }, facts: FactPanel) {
  drawLines(out, size, formatFactLines(facts));
}

function drawLines(out: FlatScene, size: { width: number; height: number }, lines: readonly string[]) {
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
