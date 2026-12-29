/**
 * The faults of an interface, found by going over it with a hand: controls without a name, that cannot be reached, that lie over each
 * other, and that do nothing when pressed. Wide and upright. Nothing here knows one page from another.
 */
import { usage } from '../../../src/ui/verbs.mjs';
import { picture, standingFaults } from './see.mjs';

export const SIZES = { wide: [1280, 800], upright: [390, 844] };
const key = t => t.role + ' ' + t.name;
/** What a press may change: the controls and their state, the writing on a canvas, the place and the address. Running numbers are not among them. */
export function signature(seen, place, href) {
  return JSON.stringify([seen.things.filter(t => t.presses || t.role === 'dialog').map(t => [t.role, t.name, t.value, (t.state ?? []).filter(s => s !== 'focused')]),
    seen.words.map(w => w.text), place && [place.frame, place.cell, place.offset, place.rows, place.body], href]);
}
/** Controls a single press says nothing about: a list opens a window of the system's own, a field waits for letters, the scene is for dragging. */
const untried = t => ['combobox', 'textbox', 'picture', 'surface', 'file'].includes(t.role);

// source: OURS, a control shows what it does within two seconds on the chip; far galaxies go on arriving for minutes
const REST_MS = 2000;

export async function faults({ page, hand, args: [which], flags, events, on }) {
  if (which && !SIZES[which]) usage('Use faults, faults wide or faults upright');
  const most = Number(flags.n ?? 60), until = performance.now() + 1000 * Number(flags.within ?? 600);
  const rest = () => hand.settle(on === 'chip' ? REST_MS : undefined);
  const was = page.viewportSize(), result = { faults: [], sizes: [] };
  const read = async () => ({ seen: await hand.look(), place: await hand.place(), href: page.url(), shot: await picture(page, 120000) });
  const names = seen => seen.things.filter(t => t.presses).map(key).sort().join('\n');
  for (const size of which ? [which] : Object.keys(SIZES)) {
    const [width, height] = flags.size && which ? flags.size.split('x').map(Number) : SIZES[size];
    await page.setViewportSize({ width, height });
    await hand.open(); await rest();
    const note = fault => { if (!result.faults.some(f => f.size === size && f.fault === fault.fault && (f.role === 'status' ? String(f.at) === String(fault.at) : f.name === fault.name) && f.role === fault.role && f.other === fault.other)) result.faults.push({ size, ...fault }); };
    const done = new Set(), queue = [[]], notTried = new Set(), left = new Set();
    let presses = 0, reloads = 0;
    const click = async t => { await page.mouse.click(t.point[0], t.point[1]); await rest(); };
    /** Back to where `path` leads, from the page opened anew. */
    const goBack = async path => {
      await hand.open(); await rest(); reloads++;
      for (const step of path) {
        if (performance.now() > until) return false;
        const t = (await hand.look()).things.find(t => key(t) === step);
        if (!t?.point) return false;
        await click(t);
      }
      return true;
    };
    while (queue.length) {
      const path = queue.shift();
      if (presses >= most || performance.now() > until) { left.add(path.join(' > ')); continue; }
      if (path.length && !await goBack(path)) { left.add(path.join(' > ')); continue; }
      const state = (await hand.look());
      for (const fault of standingFaults(state)) note({ ...fault, after: path.join(' > ') || undefined });
      for (const control of state.things.filter(t => t.presses)) {
        const id = key(control);
        if (done.has(id)) continue;
        if (untried(control) || on === 'chip' && control.name === 'Uncapped') { notTried.add(id); continue; }
        if (presses >= most || performance.now() > until) { left.add(id); continue; }
        let now = await hand.look();
        if (names(now) !== names(state)) {
          await page.keyboard.press('Escape'); await rest();
          now = await hand.look();
          if (names(now) !== names(state)) { await goBack(path); now = await hand.look(); }
        }
        const t = now.things.find(t => key(t) === id);
        if (!t?.point || t.why) continue;
        done.add(id); presses++;
        // Two readings before the press tell what moves by itself.
        const first = await read(), before = await read();
        events.length = 0;
        await click(t);
        let after = await read();
        const changed = () => events.length > 0 || signature(before.seen, before.place, before.href) !== signature(after.seen, after.place, after.href) ||
          first.shot.equals(before.shot) && !before.shot.equals(after.shot);
        if (!changed()) { await page.waitForTimeout(1000); after = await read(); }
        if (!changed()) note({ fault: 'does nothing when pressed', role: t.role, name: t.name, at: t.at, after: path.join(' > ') || undefined });
        const fresh = after.seen.things.filter(n => n.presses && !done.has(key(n)) && !now.things.some(o => key(o) === key(n)));
        if (fresh.length && path.length < 3) queue.push([...path, id]);
      }
    }
    result.sizes.push({ size, width, height, pressed: presses, controls: [...done], notTried: [...notTried], notReachedYet: [...left], reloads });
  }
  await page.setViewportSize(was);
  result.summary = { faults: result.faults.length, pressed: result.sizes.reduce((n, s) => n + s.pressed, 0) };
  return result;
}
