/** The lines of Settings: Controls, Video and Audio. They come with the engine. */
import { EFFECTS, HIDING, MARKS, RATES, RESOLUTIONS, type Digicam } from './digicam';
import { handRows } from './hands-page';
import type { Row } from './rows';
import * as say from './say';
import { KINDS, OUTPUTS, SOUNDING, ofKind, type SoundSettings } from './sounds';

export function settingRows(m: Digicam, tab: string, sub: number): Row[] {
  const s = m.settings;
  const pick = (id: string, name: string, words: readonly string[], at: number, put: (i: number) => void): Row => ({ id, name, text: words[at], step: d => put((at + d + words.length) % words.length), run: () => put((at + 1) % words.length), does: '' });
  const head = (name: string): Row => ({ id: 'head-' + name, name, head: true }), flip = (id: string, name: string, on: boolean, put: (on: boolean) => void): Row => ({ id, name, text: on ? 'On' : 'Off', step: () => put(!on), run: () => put(!on), does: on ? 'Off' : 'On' });
  const share = (id: string, name: string, v: number, put: (v: number) => void): Row => ({ id, name, text: Math.round(v * 100) + ' %', share: v, step: d => put(Math.min(1, Math.max(0, Math.round(v * 10 + d) / 10))), set: x => put(Math.round(x * 20) / 20) });
  // The times count only while the whole fades.
  const hides = (k: number): Row => ({ ...pick('hiding-' + k, HIDING[k]![0], HIDING[k]![1], s.hiding[k]!, i => { m.change({ hiding: s.hiding.map((v, j) => j === k ? i : v) }); m.stirred(); }), ...(k && k < 4 && s.hiding[0] !== 1 ? { held: true } : {}) });
  if (tab === 'Controls') return handRows(m, (['keys', 'pad', 'touch'] as const)[sub]!, head);
  const drawn = m.out.drawn?.() ?? null;
  if (tab === 'Video') return [
    head('Picture'),
    ...m.engine ? [flip('bare', 'Bare', m.engine.session.renderer.bare, on => { m.engine!.session.setBare(on); m.touch(); }),
      ...m.engine.session.renderer.bare ? [flip('uncapped', 'Uncapped', m.engine.session.uncapped, on => {
        m.engine!.session.uncapped = on; m.engine!.session.showAgain(); m.touch();
      })] : [],
      ...m.from(['showOctree', 'octreeChannel', 'fillCells', 'showAxesAndDustBox'])] : [],
    { ...pick('resolution', 'Resolution', RESOLUTIONS.map(r => r[0]), Math.max(0, RESOLUTIONS.findIndex(r => r[1] === s.dots)), i => { m.change({ dots: RESOLUTIONS[i]![1] }); m.out.resized?.(); }),
      text: [(RESOLUTIONS.find(r => r[1] === s.dots) ?? RESOLUTIONS[0])[0], ...drawn ? [drawn.size.join(' × ')] : []].join(', ') },
    ...drawn?.less ? [{ id: 'full-again', name: 'Smaller after a graphics fault', text: 'Try full size', run: () => m.out.again?.(), does: 'Try' }] : [],
    pick('frames', 'Most frames a second', RATES.map(r => r[0]), Math.max(0, RATES.findIndex(r => r[1] === s.frames)), i => m.change({ frames: RATES[i]![1] })),
    ...m.from(['qualityTier', 'preferHdrDisplay', 'displayGamut', 'exposureGlide', 'systemBodies']),
    head('Interface'),
    pick('size', 'Size', ['Normal', 'Large', 'Larger'], s.size, i => m.change({ size: i })),
    pick('effect', 'Screen effect', EFFECTS, s.effect, i => m.change({ effect: i as 0 })),
    head('Hiding'), hides(0), hides(1), hides(2), hides(3), { id: 'hide', name: 'Hide', text: m.sign('hide'), caps: [m.sign('hide')].filter(Boolean), run: () => m.act('hide'), does: 'Hide' },
    head('Units'),
    ...([['Length', say.LENGTHS], ['Heat', say.HEATS], ['Numbers', say.NUMBERS]] as const).map(([name, words], k) => pick('unit-' + name.toLowerCase(), name, words, s.units[k]!, i => { const units = [...s.units] as say.Units; units[k] = i; say.use(units); m.change({ units }); })),
    head('In flight'),
    pick('marks', 'Marks', MARKS, s.marks, i => m.change({ marks: i as 0, marksSet: true })),
    hides(4),
  ];
  if (tab === 'Audio') {
    const a = s.audio, put = (patch: Partial<SoundSettings>) => { m.change({ audio: { ...a, ...patch } }); m.sound('ok'); };
    return [flip('sound', 'Sound', a.on, on => put({ on })), share('volume', 'Volume', a.volume, volume => put({ volume })), pick('output', 'Output', OUTPUTS, a.output, i => put({ output: i as 0 })),
      ...SOUNDING.flatMap(k => { const [on, v] = ofKind(a, k); return [head(KINDS[k]), flip('sound-' + k, 'Sound', on, x => put({ kinds: { ...a.kinds, [k]: [x, v] } })), share('volume-' + k, 'Volume', v, x => put({ kinds: { ...a.kinds, [k]: [on, x] } })), ...(k === 'interface' ? [flip('beeps', 'Beeps', a.beeps, beeps => put({ beeps }))] : [])]; })];
  }
  return [];
}
