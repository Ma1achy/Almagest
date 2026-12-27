/** Presses everything that is drawn on every page: what answers with "no", or changes nothing at all, is dead. */
import type { PageId } from '../../../src/ui/digicam';
import { rig } from './rig';

/** Goes to the browser: a file, the clipboard, the whole screen; or shows the tab one is on. */
const OUTSIDE = /^(save|share|file|link|copy|download|report|record|bench|full|hide)/, HERE = /^(tab|sub|sight)-/;
/** These act a frame later: the eye turns, the picture is taken. */
const LATER = new Set(['fly pad-left', 'fly pad-right', 'fly line-right', 'fly pad-set', 'fly line-set', 'camera pad-set', 'camera line-set', 'fly rise-up', 'fly rise-down', 'orbit tool-shutter', 'fly tool-shutter', 'camera tool-shutter', 'light tool-shutter', 'time tool-shutter']);
/** Lines that only tell which keys move, and Undo while there is nothing to undo. */
const TELLS = /^row-key-(move|look|undo)/;
export function dead(scenes = ['barred', 'system:3'], size: [number, number] = [720, 450], hand: 'keys' | 'touch' = 'keys'): string[] {
  const out: string[] = [];
  for (const scene of scenes) {
    const fresh = () => { const r = rig(...size, scene.startsWith('system') ? 'spiral' : scene); r.m.attach(r.engine); if (scene.startsWith('system')) r.engine.loadScene(scene); r.run(2); r.m.settings.first = false; r.m.wake(); r.m.hands.use(hand); return r; };
    let r = fresh();
    const pages: [string, () => void][] = [...(['orbit', 'fly', 'camera', 'light', 'time'] as const).map((x): [string, () => void] => [x, () => { r.m.turn(x); }]), ['look', () => { r.m.turn('orbit'); r.m.look(); }], ...(['edit', 'gear', 'settings', 'colours', 'places', 'find', 'path', 'devices', 'keys'] as PageId[]).map((x): [string, () => void] => [x, () => { r.m.open(x); }])];
    for (const [name, open] of pages) {
      r = fresh(); open(); const tabs = Math.max(1, r.m.page ? r.m.tabs().length : 1);
      for (let tab = 0; tab < tabs; tab++) {
        const go = () => { r = fresh(); open(); if (r.m.page && tabs > 1) r.m.tab(0, tab); r.m.wake(); };
        go(); const ids = [...new Set(r.draw().zones.filter(z => !z.slide && !z.field).map(z => z.id))], label = tabs > 1 ? '/' + r.m.tabs()[tab] : '';
        for (const id of ids) {
          if (LATER.has(`${name} ${id}`) || TELLS.test(id)) continue;
          if (OUTSIDE.test(id.replace(/^(line|key|row|mode|tool)-/, '')) || HERE.test(id)) continue;
          go(); const z = r.draw().zones.find(x => x.id === id); if (!z || z.on) continue;
          // A grey arrow of the pad says that there is no way on.
          if (id.startsWith('pad-') && !r.m.duty()[id.slice(4) as 'set'][1]) continue;
          const seen = () => { const { page, mode, typing, listen, looking, further, settings, camRow, awake, hidden, measure, told, sure, mapPick, aim, ring } = r.m as unknown as Record<string, unknown>; return JSON.stringify([page, mode, typing, listen, looking, further, settings, camRow, awake, hidden, measure, told, sure, mapPick, aim, ring, r.engine.mapped, r.engine.playing, r.engine.rate, !!r.engine.trip, r.session.clock.now, r.session.params, r.session.obs, r.session.camera, r.engine.record], (_, v) => typeof v === 'bigint' ? String(v) : v instanceof Set ? [...v] : v); };
          const was = seen(), n = r.sounds.length; z.act(); if (id.startsWith('row-') && seen() === was) z.act();
          const no = r.sounds.slice(n).includes('no'); if (no || seen() === was) out.push(`${scene} ${name}${label}: ${id} "${z.label}"${no ? ' says no' : ''}`);
        }
      }
    }
  }
  return out;
}
