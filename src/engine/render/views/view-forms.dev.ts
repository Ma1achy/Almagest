import { plugCards } from '../../../core/plugs/cards';
import type { SurfaceChannel } from '../matter/surface/channels';
import { materialForm } from './debug/material.dev';
import { triangle } from './debug/shape.dev';
import type { ViewCard } from '../../../core/plugs/views';
import type { ItemValue } from './items.dev';
import type { GroundPaint } from './ground/painted.dev';
import type { LightPart } from '../matter/surface/light-parts';
import { cellColour } from '../debug-picture/cells';

export type Channel = readonly [number, number, number, number];
export interface LookForm {
  readonly what: 'distance' | 'tilt' | 'count' | 'tiles' | 'item' | 'seam' | 'shape' | 'matter' | 'surface-level' | 'ground';
  readonly unit: string;
  readonly channel?: Channel;
  readonly item?: ItemValue;
  readonly only?: string;
  readonly ground?: GroundPaint;
  readonly over?: boolean;
  readonly logarithmic?: boolean;
  readonly range?: readonly [number, number];
  readonly colours: readonly string[];
  readonly stepped?: boolean;
}
export interface PanelRow { label: string; value: number; unit: string; note?: string }
export interface Panel { rows: PanelRow[]; line?: readonly number[]; note?: string }
export type PanelName = 'passes' | 'writes' | 'time' | 'dropped' | 'memory' | 'waits' | 'failing' | 'lag' | 'clock' | 'chip-owners' | 'chip-leaks';
export interface OnBare {
  readonly label?: string;
  readonly sentence?: string;
  readonly scale?: string;
  readonly look?: LookForm;
  readonly part?: LightPart;
  readonly panel?: PanelName;
  readonly field?: string;
  readonly waits?: string;
  readonly unit?: string;
}

const hex = (abgr: number) => '#' + [0, 8, 16].map(bit => (abgr >>> bit & 255).toString(16).padStart(2, '0')).join('');
const far = ['#fff6d8', '#ffc24a', '#ff6b35', '#d8347e', '#8a45e6', '#3f7dfa', '#27d3d6'];
export const heat = ['#000000', '#d03579', '#ffec53'];
const steps = Array.from({ length: 13 }, (_, i) => hex(cellColour(i - 2)));
const hues = ['#e550ff', '#258fff', '#ff3930', '#ffd740', '#808898', '#46f7c5', '#ffffff', '#ff9b45'];
const HEAT = '0 black, half the most pink, the most yellow';
const TILES = HEAT + '. A tile is 16 pixels wide and tells up to 2,048';
const LEVELS = 'Red for the largest cell through green to violet, thirteen steps, then again';

const count = (channel: Channel, unit: string): LookForm => ({ what: 'count', channel, unit, colours: heat });
const tiles = (channel: Channel, unit: string): LookForm => ({ what: 'tiles', channel, unit, colours: heat });
const levels = (only: string): OnBare => ({ scale: LEVELS, look: { what: 'item', item: 'level', only, unit: 'level', colours: steps, stepped: true } });
const waits = (waits: string): OnBare => ({ waits });

const gas = waits('gas and dust in the new picture'), light = waits('light on surfaces in the new picture'), bent = waits('bent light in the new picture');
const air = waits('air, sea and clouds in the new picture'), shapes = waits('things with a shape in the new picture: they stand as marks and axes');
const oneLevel = waits('a second level of it: it is drawn in one');

export const PLUG_WAITS: Readonly<Record<string, string>> = {
  'laid-records/real-sky': 'a real-sky catalogue blend overlay on the bare engine',
  'rock-wall/rock-faces': 'vertical cliff and overhang geometry in the bare picture',
};

const material = (id: SurfaceChannel) => materialForm(id, heat);
const provided = (face: 'picture' | 'substances' | 'light') =>
  (plugCards as readonly { gives?: Readonly<Record<string, unknown>> }[]).some(plug => plug.gives?.[face]);

const styles = { material, triangle, gas, light, count, tiles, HEAT, TILES, heat, hues, far };

declare module '../../../core/plugs/views' {
  interface ViewCard {
    readonly onBare?: OnBare | ((palette: typeof styles) => OnBare);
    readonly alike?: string;
  }
}

export function plugViewForm(owner: string, card: ViewCard): OnBare | undefined {
  if (card.onBare) return typeof card.onBare === 'function' ? card.onBare(styles) : card.onBare;
  const fullId = card.id.includes('/') ? card.id : `${owner}/${card.id}`;
  const waiting = PLUG_WAITS[fullId];
  return waiting ? waits(waiting) : undefined;
}

export function formOf(owner: string, card: ViewCard, has = provided): OnBare | undefined {
  const form = viewForm(owner, card);
  if (form?.look?.what !== 'matter') return form;
  const missing = (['picture', 'substances', 'light'] as const).filter(face => !has(face));
  return missing.length ? { scale: form.scale, unit: form.look.unit, waits: missing.join(' and ') + ' for surfaces' } : form;
}

function viewForm(owner: string, card: ViewCard): OnBare | undefined {
  if (card.onBare) return typeof card.onBare === 'function' ? card.onBare(styles) : card.onBare;
  if (card.channel || card.marks || card.id === 'patches') return;
  if (card.id === 'none') return {};
  if (card.id === 'scattering') return material(card.id);
  switch (owner) {
    case 'galaxy-laws': return card.id === 'population' ? waits('the kind of each star among what its mark carries') : gas;
    case 'light-lens': return bent;
    case 'solid-contact': return waits('the solid shapes drawn into the new picture. The physics shapes command lists them');
    case 'body-motion': return waits('bodies that move in the new picture');
    case 'planet':
      if (card.id === 'material') return { sentence: 'Show the main material of the ground.', scale: 'One hue for each material, named in the key', field: 'ground.matter' };
      return card.id === 'balls' ? waits('a count of ball tests. The picture draws balls as surfaces') : air;
    default: return waits('a drawing method from ' + owner);
  }
}

export function levelForm(name: string): OnBare {
  switch (name) {
    case 'ground': case 'stars': return levels(name);
    case 'sea': case 'clouds': case 'air': case 'water': return air;
    case 'universe': return waits('the level of each mark of the web among what it carries. The frame command counts them');
    case 'galaxies': case 'planets': case 'moons': case 'rings': return oneLevel;
    case 'volume': case 'march': return gas;
    case 'particles': return waits('particles in the new picture');
    default: return shapes;
  }
}
