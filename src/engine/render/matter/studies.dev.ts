import { shoreSpecimens } from '../../simulate/matter/specimens';
import type { Panel, Sheet } from './panels.dev';

export function study(rows: readonly Panel[], widths = [.1, 1, 8, 60], highSun = false): Sheet {
  return {
    across: 2 * widths.length, px: 176, title: (highSun ? 'High' : 'Low') + ' sun on test terrain, dry then wet, metres',
    panels: rows.flatMap(panel => widths.flatMap(widthM => [0, 1].map(wet => ({
      ...panel, widthM, wet, highSun, terrain: true, label: panel.label + ' ' + widthM + (wet ? ' wet' : ''),
    })))),
  };
}

export function studies(specimens: readonly Panel[]) {
  const views: Record<string, Sheet> = {};
  const shore = Array.from(shoreSpecimens, ([label, row]) => ({ label, row, wall: false, age: 1, widthM: .1 }));
  views.deposition = { ...study(shore), px: 288 };
  for (let i = 0; i < specimens.length; i += 7) {
    views['study' + (1 + i / 7)] = study(specimens.slice(i, i + 7));
  }
  return views;
}
