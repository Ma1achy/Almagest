import { shoreSpecimens } from '../../simulate/matter/specimens';
import type { Panel, Sheet } from './panels.dev';

function study(rows: readonly Panel[]): Sheet {
  return {
    across: 8, px: 176, title: 'Low sun on test terrain, dry then wet, metres',
    panels: rows.flatMap(panel => [.1, 1, 8, 60].flatMap(widthM => [0, 1].map(wet => ({
      ...panel, widthM, wet, terrain: true, label: panel.label + ' ' + widthM + (wet ? ' wet' : ''),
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

