export type SoundId = 'down' | 'up' | 'detent' | 'gauge' | 'motor' | 'shutter' | 'move' | 'ok' | 'back' | 'no' | 'open' | 'saved' | 'start';

/** What a sound belongs to; each has a volume of its own. */
export const KINDS = { interface: 'Interface', craft: 'Engine and ship', weather: 'Wind and water', animals: 'Animals', music: 'Music of the data', voices: 'Voices' } as const;
export type Kind = keyof typeof KINDS;
/** The kinds that sound today. The others are named so that they find their place; they are not shown. */
export const SOUNDING: readonly Kind[] = ['interface'];
export const OUTPUTS = ['Stereo', 'Mono', 'Headphones'] as const;
export interface SoundSettings {
  on: boolean; volume: number;
  /** Two speakers, one, or headphones: then the browser's own head model tells directions, height and behind too. */ output: 0 | 1 | 2;
  /** The small beeper beside the clicks. */ beeps: boolean;
  kinds: Partial<Record<Kind, [on: boolean, volume: number]>>;
}
export const SILENT: SoundSettings = { on: false, volume: .6, output: 0, beeps: true, kinds: {} };
export const ofKind = (s: SoundSettings, k: Kind): [on: boolean, volume: number] => s.kinds[k] ?? [true, 1];
/** Kept settings, whatever they hold, as settings. */
export function soundSettings(x: unknown): SoundSettings {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, share = (v: unknown, usual: number) => typeof v === 'number' && v >= 0 && v <= 1 ? v : usual, kinds: SoundSettings['kinds'] = {};
  for (const k of Object.keys(KINDS) as Kind[]) { const v = (o.kinds as Record<string, unknown> | undefined)?.[k]; if (Array.isArray(v)) kinds[k] = [v[0] !== false, share(v[1], 1)]; }
  return { on: o.on === true, volume: share(o.volume, SILENT.volume), output: o.output === 1 || o.output === 2 ? o.output : 0, beeps: o.beeps !== false, kinds };
}
/** How loud a kind is, 0 to 1; the ear hears steps of the slider as even. */
export const level = (s: SoundSettings, k: Kind) => { const [on, v] = ofKind(s, k); return s.on && on ? (s.volume * v) ** 2 : 0; };
