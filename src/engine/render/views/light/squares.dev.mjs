// source: OURS, a pixel without light is shown within a few levels of black, and one with too much within a few of white
const BLACK = 10, WHITE = 250;
// source: OURS, the blocks in which light is asked for are 4 to 32 pixels wide, and a soft edge takes some of it
const LEAST_PX = 6, MOST_PX = 40, LEAST_LONG = .4;
// source: ESTIMATE, the soft corner of the next block may close a fifth of a side
const OPEN_SIDE = .8;
// source: OURS, the soft edge about a block of the meadow of 31 Dec 2026 is three pixels wide
const AROUND_PX = 4;
// source: ESTIMATE, a sixth of the range of the screen stands out from what is around it
const LEAST_STEP = 40;
// source: ESTIMATE, a slanted shadow goes on past two of the sides, and a dark neighbour of a block is still lighter than none
const LEAST_SIDE = 15;

export function groupsOf(is, wide, high) {
  const seen = new Uint8Array(is.length), groups = [];
  for (let start = 0; start < is.length; start++) {
    if (!is[start] || seen[start]) continue;
    const all = [start];
    let x0 = wide, y0 = high, x1 = -1, y1 = -1;
    seen[start] = 1;
    for (let k = 0; k < all.length; k++) {
      const n = all[k], x = n % wide, y = (n - x) / wide;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const next of [x > 0 ? n - 1 : -1, x < wide - 1 ? n + 1 : -1, n - wide, n + wide])
        if (next >= 0 && next < is.length && is[next] && !seen[next]) { seen[next] = 1; all.push(next); }
    }
    groups.push({ x0, y0, x1, y1, all });
  }
  return groups;
}

function widest(free, wide, { x0, y0, x1, y1 }) {
  const up = new Int32Array(x1 - x0 + 1);
  let best;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    up[x - x0] = free[y * wide + x] ? up[x - x0] + 1 : 0;
    for (let left = x, tall = up[x - x0]; left >= x0 && tall; left--) {
      tall = Math.min(tall, up[left - x0]);
      if (tall * (x - left + 1) > (best ? best.widthPx * best.heightPx : 0)) best = { x: left, y: y - tall + 1, widthPx: x - left + 1, heightPx: tall };
    }
  }
  return best;
}

function sidesOpen(is, wide, high, { x, y, widthPx, heightPx }) {
  const share = (n, at) => { let open = 0; for (let k = 0; k < n; k++) { const [px, py] = at(k); if (px < 0 || py < 0 || px >= wide || py >= high || !is[py * wide + px]) open++; } return open / n; };
  return Math.min(share(widthPx, k => [x + k, y - 1]), share(widthPx, k => [x + k, y + heightPx]), share(heightPx, k => [x - 1, y + k]), share(heightPx, k => [x + widthPx, y + k])) >= OPEN_SIDE;
}

function lightAround({ widthPx: wide, heightPx: high, values }, { x, y, widthPx, heightPx }) {
  const side = (n, at) => { const all = []; for (let k = 0; k < n; k++) { const [px, py] = at(k); if (px >= 0 && py >= 0 && px < wide && py < high) all.push(values[py * wide + px]); } return all.sort((a, b) => a - b); };
  const sides = [side(widthPx, k => [x + k, y - AROUND_PX]), side(widthPx, k => [x + k, y + heightPx - 1 + AROUND_PX]), side(heightPx, k => [x - AROUND_PX, y + k]), side(heightPx, k => [x + widthPx - 1 + AROUND_PX, y + k])].filter(all => all.length);
  const middle = all => all[all.length >> 1];
  return { around: middle(sides.flat().sort((a, b) => a - b)), sides: sides.map(middle) };
}

// source: OURS, a thing of the world has a slanted or a round edge somewhere; a block of missing light has four straight ones
export function findSquares(field) {
  const { widthPx: wide, heightPx: high, values } = field, found = [];
  for (const [kind, holds, level] of [['black', v => v <= BLACK, 0], ['white', v => v >= WHITE, 255]]) {
    const is = Uint8Array.from(values, v => Number(holds(v))), free = is.slice();
    const small = groupsOf(is, wide, high).filter(({ x0, y0, x1, y1, all }) => all.length >= LEAST_PX ** 2 && x1 - x0 < 2 * MOST_PX && y1 - y0 < 2 * MOST_PX);
    for (const group of small) for (;;) {
      const one = widest(free, wide, group);
      if (!one || Math.min(one.widthPx, one.heightPx) < LEAST_PX) break;
      for (let y = one.y; y < one.y + one.heightPx; y++) free.fill(0, y * wide + one.x, y * wide + one.x + one.widthPx);
      if (Math.max(one.widthPx, one.heightPx) > MOST_PX || Math.min(one.widthPx, one.heightPx) < LEAST_LONG * Math.max(one.widthPx, one.heightPx)) continue;
      const { around, sides } = lightAround(field, one);
      if (Math.abs(around - level) >= LEAST_STEP && sides.every(light => Math.abs(light - level) >= LEAST_SIDE) && sidesOpen(is, wide, high, one)) found.push({ kind, ...one, around });
    }
  }
  return found.sort((a, b) => b.widthPx * b.heightPx - a.widthPx * a.heightPx);
}
