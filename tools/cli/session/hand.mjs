/**
 * A hand on the page: mouse, keys, fingers, a pad and the size of the window, all as the browser's own input at a place. Nothing here
 * calls what lies behind a control, and nothing knows one page from another.
 */
import { usage } from '../../../src/ui/verbs.mjs';
import { picture, readThings } from './see.mjs';
import { journey, turnedDeg } from './journey.mjs';

/** Where one is: the engine's verbs where the page answers them, and what the page tells by `almagestPlace`. */
async function whereabouts() {
  const told = window.almagestPlace?.() ?? null, ask = window.almagest?.ask;
  if (!ask || !window.almagest.ready) return told;
  try {
    const { value } = await ask(['where']), near = (await ask(['near'])).value;
    // The link that holds the whole state is kilobytes long and says nothing to a reader.
    if (value.address?.startsWith('#state=')) delete value.address;
    return { ...told, ...value, near: near.map(({ name, id, distanceM }) => ({ name: name ?? id, distanceM })).sort((a, b) => a.distanceM - b.distanceM).slice(0, 8) };
  } catch { return told; }
}

/** A controller that the page finds where the browser would show one: there is no real one to press. */
export function padInThePage() {
  const real = navigator.getGamepads?.bind(navigator) ?? (() => []);
  const pad = { id: 'Hand (STANDARD GAMEPAD Vendor: 045e Product: 028e)', index: 0, connected: false, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), timestamp: 0 };
  navigator.getGamepads = () => pad.connected ? [pad] : real();
  globalThis.handPad = (kind, index, value) => {
    if (!pad.connected) { pad.connected = true; dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad })); }
    if (kind === 'button') pad.buttons[index] = { pressed: value > .5, value };
    else { pad.axes[index] = value[0]; pad.axes[index + 1] = value[1]; }
    pad.timestamp = performance.now();
  };
}
const PAD = ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right', 'home'];
export const ACTIONS = ['move', 'press', 'hold', 'double', 'drag', 'wheel', 'keys', 'down', 'up', 'text', 'choose', 'tap', 'swipe', 'pinch', 'pad', 'size', 'wait'];

const point = word => /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(word ?? '') ? word.split(',').map(Number) : null;
const number = (word, otherwise, what) => {
  const n = word === undefined ? otherwise : Number(word);
  if (!Number.isFinite(n)) usage('Give ' + what + ' as a number');
  return n;
};
const lower = s => String(s).toLowerCase();

/** The one thing that `word` names: a ref, its name in full, or a part of one name only. Text drawn on a canvas counts too. */
export function findThing({ things, words = [] }, word) {
  if (word.startsWith('@')) return things.find(t => t.ref === word) ?? usage('Nothing has the ref ' + word + '. Run see again');
  const sought = lower(word);
  for (const fits of [n => lower(n) === sought, n => lower(n).includes(sought)]) {
    let found = [...things.filter(t => fits(t.name)), ...words.filter(w => fits(w.text)).map(w => ({ name: w.text, point: w.at, reach: true }))];
    for (const better of [t => t.presses, t => t.reach]) if (found.some(better)) found = found.filter(better);
    if (found.length === 1) return found[0];
    if (found.length) usage(word + ' names ' + found.length + ' things: ' + found.slice(0, 8).map(t => (t.ref ?? t.point.join(',')) + ' ' + t.name).join('; '));
  }
  return usage('Nothing on the page is named ' + word + '. Run see');
}

/** What one reading has that the other has not, by role and name, and the values that changed. */
export function differences(before, after) {
  const by = seen => new Map(seen.things.map(t => [t.ref, t]));
  const a = by(before), b = by(after), label = t => t.role + ' ' + t.name.slice(0, 60);
  const appeared = [], gone = [], changed = [];
  for (const [ref, t] of b) {
    const was = a.get(ref);
    if (!was) appeared.push(label(t));
    else {
      const now = JSON.stringify([t.name, t.value, t.state]), then = JSON.stringify([was.name, was.value, was.state]);
      if (now !== then && t.role !== 'text' && !(t.role === 'status' && !t.presses))
        changed.push({ thing: label(t), ...was.name !== t.name ? { was: was.name, is: t.name } : { was: was.value ?? was.state ?? null, is: t.value ?? t.state ?? null } });
    }
  }
  for (const [ref, t] of a) if (!b.has(ref)) gone.push(label(t));
  const texts = seen => new Set(seen.words.map(w => w.text)), was = texts(before), is = texts(after);
  appeared.push(...[...is].filter(w => !was.has(w)).map(w => 'writing ' + w));
  gone.push(...[...was].filter(w => !is.has(w)).map(w => 'writing ' + w));
  const cut = list => list.length > 30 ? [...list.slice(0, 30), list.length - 30 + ' more'] : list;
  return { appeared: cut(appeared), gone: cut(gone), changed: cut(changed) };
}

const frames = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));

export async function hands({ page, context, errors, events, timeout, only = false }) {
  const held = new Set(), stepsPerSecond = only ? 120 : 20;
  let cdp;
  const place = () => page.evaluate(whereabouts);
  const look = () => page.evaluate(readThings);
  const wait = seconds => page.waitForTimeout(seconds * 1000);
  /** Two pictures on, and until what the eye asked for has come. */
  const settle = async (mostMs = 60000) => {
    await wait(.25); await page.evaluate(frames);
    await page.waitForFunction(() => !window.almagestPlace?.()?.busy, null, { timeout: Math.min(timeout, mostMs), polling: 250 }).catch(() => {});
  };
  const where = async word => {
    if (word === undefined) usage('Give a place x,y, a name or a @ref');
    const at = point(word);
    if (at) return { at };
    const thing = findThing(await look(), word);
    if (!thing.point) usage((thing.name || word) + ' cannot be reached: ' + (thing.why ?? 'not on the screen') + (thing.coveredBy ? ' by ' + thing.coveredBy : ''));
    return { at: thing.point, thing: thing.name };
  };
  const touch = async (type, points) => {
    if (!cdp) {
      cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  };
  /** Fingers from where they are to where they go, over `seconds`. */
  const fingers = async (from, to, seconds, during) => {
    await touch('touchStart', from);
    const steps = Math.max(5, Math.round(seconds * stepsPerSecond));
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', from.map(([x, y], k) => [x + (to[k][0] - x) * i / steps, y + (to[k][1] - y) * i / steps]));
      await wait(seconds / steps);
      await during();
    }
    await touch('touchEnd', []);
  };
  const mouseTo = async ([x, y]) => page.mouse.move(x, y);
  const keysOf = word => word.split('+').map(k => k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : k.length === 1 && /\d/.test(k) ? 'Digit' + k : k);

  /** Each does its action; `during` is called while time passes, to note what is passed. */
  const actions = {
    async move([target]) { const to = await where(target); await mouseTo(to.at); return to; },
    async press([target, button = 'left']) {
      if (!['left', 'right', 'middle'].includes(button)) usage('Press with left, right or middle');
      const to = await where(target); await mouseTo(to.at); await page.mouse.down({ button }); await wait(.06); await page.mouse.up({ button }); return to;
    },
    async double([target]) { const to = await where(target); await page.mouse.dblclick(to.at[0], to.at[1], { delay: 40 }); return to; },
    async hold([target, seconds], during) {
      const to = await where(target); await mouseTo(to.at); await page.mouse.down();
      try { await during(number(seconds, 1, 'seconds')); } finally { await page.mouse.up(); }
      return to;
    },
    async drag([from, to, seconds], during) {
      const a = await where(from), b = await where(to), s = number(seconds, .5, 'seconds');
      await mouseTo(a.at); await page.mouse.down();
      try {
        // By the clock, as an arm moves: a step that took long is made up by the next, so the drag lasts as long as was asked.
        const began = performance.now();
        for (let part = 0; part < 1;) {
          part = Math.min(1, (performance.now() - began) / (s * 1000));
          await mouseTo([a.at[0] + (b.at[0] - a.at[0]) * part, a.at[1] + (b.at[1] - a.at[1]) * part]);
          if (part < 1) await during(1 / stepsPerSecond);
        }
      } finally { await page.mouse.up(); }
      return { at: a.at, to: b.at };
    },
    async wheel([target, down, across]) {
      const to = await where(target); await mouseTo(to.at); await page.mouse.wheel(number(across, 0, 'pixels across'), number(down, undefined, 'pixels down')); return to;
    },
    async keys([keys, seconds], during) {
      if (!keys) usage('Give keys, as w or w+ShiftLeft');
      const list = keysOf(keys), fresh = list.filter(k => !held.has(k));
      try { for (const k of fresh) await page.keyboard.down(k); await during(number(seconds, .08, 'seconds')); }
      finally { for (const k of fresh.reverse()) await page.keyboard.up(k); }
      return { keys: list };
    },
    async down([keys]) { for (const k of keysOf(keys ?? usage('Give a key'))) { await page.keyboard.down(k); held.add(k); } return {}; },
    async up([keys]) {
      for (const k of keys ? keysOf(keys) : [...held]) { await page.keyboard.up(k); held.delete(k); }
      return {};
    },
    async text(words) { await page.keyboard.type(words.join(' '), { delay: 30 }); return { text: words.join(' ') }; },
    async choose([target, ...rest]) {
      const option = rest.join(' '), to = await where(target), thing = findThing(await look(), target);
      const index = thing.options?.findIndex(o => lower(o) === lower(option)) ?? -1;
      if (index < 0) usage('Choose one of ' + (thing.options?.join(', ') ?? 'a list of choices, which this has not'));
      // A list opens a window of the system's own, which a browser without a screen has not: it is focused and typed, as by someone who knows it.
      await page.mouse.click(to.at[0], to.at[1]);
      await page.keyboard.press('Escape');
      await page.keyboard.type(thing.options[index], { delay: 20 });
      await page.keyboard.press('Tab');
      return { ...to, option: thing.options[index] };
    },
    async tap([target, times = '1', count = '1']) {
      const to = await where(target), n = number(count, 1, 'fingers');
      const points = Array.from({ length: n }, (_, i) => [to.at[0] + i * 40, to.at[1]]);
      for (let i = 0; i < number(times, 1, 'times'); i++) { await touch('touchStart', points); await wait(.05); await touch('touchEnd', []); await wait(.08); }
      return to;
    },
    async swipe([from, to, seconds, count = '1'], during) {
      const a = await where(from), b = await where(to), n = number(count, 1, 'fingers');
      const at = p => Array.from({ length: n }, (_, i) => [p[0] + i * 40, p[1]]);
      await fingers(at(a.at), at(b.at), number(seconds, .4, 'seconds'), () => during(0));
      return { at: a.at, to: b.at };
    },
    async pinch([target, from, to, seconds], during) {
      const c = await where(target), d0 = number(from, undefined, 'the gap at the start'), d1 = number(to, undefined, 'the gap at the end');
      const at = d => [[c.at[0] - d / 2, c.at[1]], [c.at[0] + d / 2, c.at[1]]];
      await fingers(at(d0), at(d1), number(seconds, .4, 'seconds'), () => during(0));
      return c;
    },
    async pad([name, ...rest], during) {
      const stick = ['ls', 'rs'].indexOf(name), index = PAD.indexOf(name);
      if (stick < 0 && index < 0) usage('Use pad ' + PAD.join(' ') + ', or pad ls x,y and pad rs x,y');
      const value = stick < 0 ? 1 : point(rest.shift()) ?? usage('Give the stick as x,y from -1 to 1');
      const send = v => page.evaluate(([kind, i, v]) => window.handPad(kind, i, v), stick < 0 ? ['button', index, v] : ['stick', stick * 2, v]);
      // The page sees a controller only once it is there; the first look finds it at rest.
      await send(stick < 0 ? 0 : [0, 0]); await page.evaluate(frames); await send(value);
      try { await during(number(rest[0], .15, 'seconds')); } finally { await send(stick < 0 ? 0 : [0, 0]); }
      return {};
    },
    async size([size]) {
      const [width, height] = /^\d{2,5}x\d{2,5}$/.test(size ?? '') ? size.split('x').map(Number) : usage('Give a size as 390x844');
      await page.setViewportSize({ width, height });
      return { size };
    },
    async wait([seconds], during) { await during(number(seconds, 1, 'seconds')); return {}; },
  };

  async function act([action, ...args]) {
    if (!Object.hasOwn(actions, action)) usage('Use hand ' + ACTIONS.join(', '));
    if (only) {
      errors.length = 0;
      const done = await actions[action](args, wait);
      return { did: [action, ...args].join(' '), ...done, held: [...held], errors: [...errors] };
    }
    const before = await look(), from = await place(), samples = [from];
    const shot = await picture(page, timeout);
    events.length = 0; errors.length = 0;
    let noted = performance.now();
    const during = async seconds => {
      const until = performance.now() + seconds * 1000;
      do {
        await wait(Math.min(.5, Math.max(0, until - performance.now()) / 1000));
        if (performance.now() - noted > 500) { samples.push(await place()); noted = performance.now(); }
      } while (performance.now() < until);
    };
    const done = await actions[action](args, during);
    await settle();
    const after = await look(), to = await place();
    samples.push(to);
    const bare = p => { if (!p) return p; const { rows, busy, ...rest } = p; return { ...rest, ...busy ? { busy } : {} }; };
    return { did: [action, ...args].join(' '), ...done, ...differences(before, after), pictureChanged: !shot.equals(await picture(page, timeout)),
      from: bare(from), to: bare(to), ...journey(samples), turnedDeg: turnedDeg(from, to),
      held: [...held], events: [...events], errors: [...errors] };
  }
  return { act, held: () => [...held], place, look, settle };
}
