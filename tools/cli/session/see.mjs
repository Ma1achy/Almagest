/** What a page shows, read from its own document: the things that can be pressed or read, and the whole of it as one picture. Any page. */

/** Runs in the page: keeps the elements for later (`globalThis.handThings`), so that a ref names the same thing. */
export function readThings() {
  const PRESS = 'button,a[href],input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=slider],[role=checkbox],[role=switch],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true],[tabindex]:not([tabindex="-1"])';
  const HANDLERS = ['onclick', 'ondblclick', 'onpointerdown', 'onmousedown', 'onwheel', 'onpointermove', 'ontouchstart'];
  const said = s => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const own = el => said([...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' '));
  const nameOf = el => said(el.getAttribute('aria-label')
    || el.getAttribute('aria-labelledby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
    || [...el.labels ?? []].map(l => l.textContent).join(' ')
    || (el.matches('button,a,summary,[role]') ? el.textContent : '')
    || el.getAttribute('title') || el.getAttribute('alt') || el.getAttribute('placeholder'));
  const roleOf = (el, presses) => el.getAttribute('role') ?? (el.localName === 'input' ? { range: 'slider', checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', file: 'file' }[el.type] ?? 'textbox'
    : { button: 'button', a: 'link', select: 'combobox', textarea: 'textbox', canvas: 'picture', output: 'status', summary: 'button' }[el.localName] ?? (presses ? 'surface' : 'text'));
  const short = el => el.localName + (el.id ? '#' + el.id : '') + (el.getAttribute('aria-label') ? ' "' + el.getAttribute('aria-label') + '"' : '');
  const things = globalThis.handThings ??= [], found = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('[data-hand-copy],script,style,option')) continue;
    // A surface that keeps the browser's own gestures from itself takes a hand's, though its listeners cannot be seen.
    const presses = el.matches(PRESS) || HANDLERS.some(h => typeof el[h] === 'function') || getComputedStyle(el).touchAction === 'none';
    const text = own(el);
    if (!presses && !el.matches('canvas,output,[role],[aria-label]') && !text) continue;
    const box = el.getBoundingClientRect(), style = getComputedStyle(el);
    const gone = style.display === 'none' || style.visibility === 'hidden' || !el.checkVisibility() || el.hidden;
    if (gone || el.closest('[aria-hidden=true]')) continue;
    let ref = things.indexOf(el);
    if (ref < 0) ref = things.push(el) - 1;
    const thing = { ref: '@' + ref, role: roleOf(el, presses), name: nameOf(el) || text, at: [box.x, box.y, box.width, box.height].map(Math.round) };
    if (presses) thing.presses = true;
    if (el.localName === 'input' && !['button', 'submit', 'checkbox', 'radio', 'file'].includes(el.type) || el.localName === 'textarea') thing.value = el.value;
    if (el.localName === 'select') { thing.value = el.selectedOptions[0]?.text ?? ''; thing.options = [...el.options].map(o => o.text); }
    if (el.localName === 'output' || el.getAttribute('role') === 'status') thing.value = said(el.value || el.textContent);
    if (el.type === 'range') Object.assign(thing, { min: +(el.min || 0), max: +(el.max || 100), step: el.step || '1' });
    if (el.hasAttribute('aria-valuenow')) Object.assign(thing, { value: el.getAttribute('aria-valuenow'), min: el.getAttribute('aria-valuemin'), max: el.getAttribute('aria-valuemax') });
    const state = [el.disabled || el.getAttribute('aria-disabled') === 'true' ? 'disabled' : '', el.checked ? 'checked' : '', document.activeElement === el ? 'focused' : '',
      ...['pressed', 'expanded', 'selected', 'checked'].map(k => el.getAttribute('aria-' + k) === 'true' ? k : '')].filter(Boolean);
    if (state.length) thing.state = [...new Set(state)];
    // Can a hand get there now: the middle and four places within it are asked what lies on top.
    let why = '';
    if (box.width < 1 || box.height < 1) why = 'no size';
    else if (box.right <= 0 || box.bottom <= 0 || box.left >= innerWidth || box.top >= innerHeight) why = 'outside the window';
    else if (style.pointerEvents === 'none') why = 'lets the pointer through';
    else {
      let over;
      for (const [u, v] of [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]]) {
        const x = box.x + box.width * u, y = box.y + box.height * v;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit === el || el.contains(hit) || hit?.closest('label')?.control === el) { thing.point = [Math.round(x), Math.round(y)]; break; }
        over ??= hit;
      }
      if (!thing.point) { why = 'covered'; if (over) thing.coveredBy = short(over); }
    }
    if (!why && state.includes('disabled')) why = 'disabled';
    if (why && presses) thing.why = why;
    thing.reach = !why;
    found.push([el, thing]);
  }
  // Which of the things holds which, so that a thing inside another is not called lying over it.
  for (const [el, thing] of found) thing.within = found.filter(([other]) => other !== el && other.contains(el)).map(([, t]) => t.ref);
  const active = document.activeElement;
  return { width: innerWidth, height: innerHeight, focus: active && active !== document.body ? short(active) : null,
    things: found.map(([, t]) => t),
    // Writing that is drawn on a canvas, where the page tells it.
    words: globalThis.almagestWords?.() ?? [] };
}


/** Runs in the page: under the chip's guard a canvas draws into a texture of its own, which a screenshot does not see. */
async function showPacedCanvases() {
  if (!globalThis.paced?.pixels) return 0;
  let copied = 0;
  for (const canvas of document.querySelectorAll('canvas:not([data-hand-copy])')) {
    if (!globalThis.paced.draws(canvas)) continue;
    const pixels = await globalThis.paced.pixels(canvas), copy = document.createElement('canvas'), box = canvas.getBoundingClientRect();
    copy.width = canvas.width; copy.height = canvas.height;
    copy.getContext('2d').putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
    copy.dataset.handCopy = '';
    copy.style.cssText = `position:absolute;left:${canvas.offsetLeft}px;top:${canvas.offsetTop}px;width:${box.width}px;height:${box.height}px;z-index:${getComputedStyle(canvas).zIndex};pointer-events:none`;
    canvas.after(copy);
    copied++;
  }
  return copied;
}

const WITHOUT_INTERFACE = 'body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }';
export async function picture(page, timeout, alone = false) {
  const copied = await page.evaluate(showPacedCanvases);
  try { return await page.screenshot({ timeout, caret: 'initial', scale: 'css', ...alone && { style: WITHOUT_INTERFACE } }); }
  finally { if (copied) await page.evaluate(() => { for (const copy of document.querySelectorAll('[data-hand-copy]')) copy.remove(); }); }
}

const overlap = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
/** Faults that show without pressing anything. */
export function standingFaults({ things, width, height, words = [] }) {
  const faults = [], controls = things.filter(t => t.presses && t.role !== 'surface');
  const say = (fault, thing, more) => faults.push({ fault, role: thing.role, name: thing.name.slice(0, 40), at: thing.at, ...more });
  for (const t of controls) {
    if (!t.name) say('no name', t);
    if (!t.reach && !['disabled'].includes(t.why)) say('cannot be reached', t, { why: t.why, coveredBy: t.coveredBy });
  }
  // A surface that fills the window lies under the controls by intent. A block of writing lies over them though it lets the pointer through.
  const small = things.filter(t => (t.presses || t.role === 'status') && !['surface', 'picture'].includes(t.role));
  if (width) for (const t of small) {
    const [x, y, w, h] = t.at;
    if (x < -2 || y < -2 || x + w > width + 2 || y + h > height + 2) say('cut off by the window', t);
  }
  small.forEach((a, i) => {
    for (const b of small.slice(i + 1)) {
      if (a.within?.includes(b.ref) || b.within?.includes(a.ref)) continue;
      const area = overlap(a.at, b.at), least = Math.min(a.at[2] * a.at[3], b.at[2] * b.at[3]);
      if (area > 4) say('lies over another', a, { other: b.name.slice(0, 40), share: Math.round(100 * area / least) / 100 });
    }
  });
  // A block of the page over writing drawn on the canvas, which lies under it.
  for (const t of things.filter(t => t.role === 'status' && t.at[2] > 1)) {
    const [x, y, w, h] = t.at, under = words.filter(o => o.at[0] >= x && o.at[0] < x + w && o.at[1] >= y && o.at[1] < y + h).map(o => o.text);
    if (under.length) say('lies over writing', t, { other: under.slice(0, 6).join(', ') });
  }
  return faults;
}
