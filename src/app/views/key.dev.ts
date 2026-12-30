import type { View } from '../../engine/render/views/debug/views.dev';
import { groundColour } from '../../engine/render/debug-picture/cells';
import { planetColour } from '../../engine/render/level/system';
import { forms } from '../../session/flight/marks.dev';
import { beltColour, moonColour, orbitColour, shipColour } from '../../session/map/ink';
import type { LookReading } from '../../session/views/index.dev';
import { lookKey } from './page.dev';
import { scaleOnBare, sentenceOnBare } from './cards.dev';

export interface Key { label: string; colour?: string }

// source: a mark's colour is stored as red, green, blue from the low byte (shaders/flat.wgsl unpack4x8unorm)
const css = (abgr: number) => `rgb(${abgr & 255} ${abgr >> 8 & 255} ${abgr >> 16 & 255})`;

export function viewKey(view: View, levels: Record<number, number> = {}, readings: readonly LookReading[] = []): Key[] {
  const pages = Object.entries(levels).sort(([a], [b]) => Number(a) - Number(b))
    .map(([level, count]) => ({ label: `Ground level ${level}: ${count} pages`, colour: css(groundColour(Number(level))) }));
  if (view.id === 'patches') return pages.length ? pages : [{ label: 'No ground in the picture' }];
  if (view.onBare?.look) return [{ label: sentenceOnBare(view) }, { label: scaleOnBare(view) }, ...lookKey(readings)];
  if (view.onBare?.panel || view.onBare?.field) return [{ label: sentenceOnBare(view) }];
  if (view.channel) return [{ label: view.sentence }];
  return [
    ...forms.map(f => ({ label: 'Far galaxy, ' + f.label, colour: css(f.colour) })),
    { label: 'This galaxy (diamond)', colour: css(0xff84d6ff) },
    // source: engine/render/debug-picture/points/stars.ts, the colours of its three lists
    { label: 'Star of the catalogue', colour: css(0xffffffff) },
    { label: 'Star every eye sees', colour: css(0xffffd8ad) },
    { label: 'Near star of one cell', colour: css(0xffa0a0ff) },
    { label: 'Sun (cross), coloured by heat' },
    { label: 'Planet (disc)', colour: css(planetColour) },
    { label: 'Moon (diamond)', colour: css(moonColour) },
    { label: 'Ship or station (square)', colour: css(shipColour) },
    { label: 'Orbit', colour: css(orbitColour) },
    { label: 'Belt edges', colour: css(beltColour) },
    ...pages,
  ];
}
