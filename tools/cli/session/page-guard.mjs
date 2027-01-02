import { permitted } from './guard.mjs';

// GPU_COSTS=Ground: says each new longest time of the passes whose name holds that word
function longestOf(word) {
  if (!word) return { piece() {} };
  const longest = new Map(), began = performance.now();
  return { piece(what, ms) {
    if (!what.includes(word) || ms <= 1.1 * (longest.get(what) ?? 0)) return;
    longest.set(what, ms);
    console.log(`GPU COST ${ms.toFixed(1)} ms at ${((performance.now() - began) / 1000).toFixed(1)} s: ${what}`);
  } };
}
export const bareGuard = (job, build) => ({ probing: true, march: false, job, build, lane: process.env.GPU_LANE, ...longestOf(process.env.GPU_COSTS) });

// source: src/core/tape/visitor.ts, the page sums its own pieces, so that none is told to this process for nothing
export const piecesStay = 'globalThis.gpuPiece = undefined;';

const drawn = page => page.evaluate(async () => { await globalThis.paced?.idle(); });

export async function barePage({ page, chip, size, url, flags, close, state, lock, browser, built = false }, tools) {
  await page.setViewportSize(size);
  const host = { ...await tools.published(page, url, flags, close, built ? { tools: true } : undefined), profiled: page, ...built && { built: true } };
  if (!chip) return host;
  const costs = () => page.evaluate(async () => { await globalThis.paced.idle(); return globalThis.paced.costs(true); });
  await tools.probe(async scale => {
    await page.setViewportSize({ width: Math.ceil(size.width * scale), height: Math.ceil(size.height * scale) });
    await drawn(page);
  }, costs, { state });
  (tools.permitted ?? permitted)();
  await page.setViewportSize(size);
  await drawn(page);
  return { ...host, guardRequest: () => { (tools.permitted ?? permitted)(); lock.touch(); },
    onDeath: stop => { browser.on('disconnected', stop); page.on('crash', stop); } };
}
