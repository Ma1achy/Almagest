import { permitted } from './guard.mjs';

export const bareGuard = (job, build) => ({ probing: true, march: false, job, build, lane: process.env.GPU_LANE });

const drawn = page => page.evaluate(async () => { await window.almagest.ask(['view', 'bare', '--bare']); await globalThis.paced?.idle(); });

export async function barePage({ page, chip, size, url, flags, close, state, lock, browser }, tools) {
  await page.setViewportSize(size);
  if (!chip) await page.addInitScript({ content: await tools.offscreen() });
  const host = { ...await tools.published(page, url, flags, close), profiled: page };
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
