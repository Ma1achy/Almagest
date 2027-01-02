import type { SoundEventKind } from '../events';
import type { Making } from '../making';
import { renderAirflow } from './airflow';
import { renderBubbles } from './bubbles';
import { renderCrackle } from './crackle';
import { renderCycle } from './cycle';
import { renderFlexure } from './flexure';
import { renderFriction } from './friction';
import { renderJet } from './jet';
import { renderStrike } from './strike';
import { renderThunder } from './thunder';
import { renderTread } from './tread';
import { renderVoice } from './voice';

interface Law { readonly summary: string; readonly needsSolid?: true; render(m: Making, kind: SoundEventKind): void }
export const LAWS = {
  flexure: { summary: 'A fracture travelling through a bending sheet', needsSolid: true, render: renderFlexure },
  strike: { summary: 'A body struck: its swings by stuff, size and shape, the push by both stuffs that meet', needsSolid: true, render: renderStrike },
  rub: { summary: 'Stick and slip of two rough faces', needsSolid: true, render: (m, kind) => renderFriction(m, false, kind) },
  roll: { summary: 'One rough face over another in small knocks', needsSolid: true, render: (m, kind) => renderFriction(m, true, kind) },
  edge: { summary: 'Eddies from an edge in moving air', render: (m, kind) => renderAirflow(m, 'edge', kind) },
  foliage: { summary: 'Leaves and spray in moving air', render: (m, kind) => renderAirflow(m, 'foliage', kind) },
  hole: { summary: 'A hole or pipe blown over', render: (m, kind) => renderAirflow(m, 'hole', kind) },
  turbulence: { summary: 'Broken flow without a tone', render: (m, kind) => renderAirflow(m, 'turbulence', kind) },
  bubble: { summary: 'Bubbles closed in by drops and falling water', render: renderBubbles },
  crackle: { summary: 'Small bursts', render: renderCrackle },
  tread: { summary: 'A foot on ground that yields, in many small breaks', needsSolid: true, render: renderTread },
  thunder: { summary: 'Shocks along a crooked channel, each heard after its own way', render: renderThunder },
  cycle: { summary: 'Engines and wings by their turn', render: renderCycle },
  jet: { summary: 'Exhaust of a rocket', render: renderJet },
  voice: { summary: 'Folds and tract by length, tension and the gas in them', render: renderVoice },
} as const satisfies Record<string, Law>;
export type LawId = keyof typeof LAWS;
export const lawOf = (id: LawId): Law => LAWS[id];
