import { usage } from '../../../src/ui/verbs.mjs';
import { shotFlags } from '../../../src/session/flight/shot-flags.dev.mjs';
import { findShot } from './shots.mjs';

export function releaseVisit(page, timeout) {
  const place = () => page.evaluate(() => globalThis.almagestPlace?.());
  const drawn = () => page.waitForFunction(() => globalThis.almagestPlace?.()?.pictureFrame > 0, null, { timeout });
  const waitAfter = (before, mostMs) => page.waitForFunction(frame => {
    const at = globalThis.almagestPlace?.();
    return at?.pictureFrame > frame && !at.busy;
  }, before, { timeout: mostMs });

  async function show(name) {
    const before = await place();
    const shown = await page.evaluate(view => globalThis.almagestVisit?.view(view), name);
    if (!shown?.ok) usage(shown?.error.message ?? 'This build cannot change the light view');
    if (before.settings.view !== shown.value.view) await waitAfter(before.pictureFrame, timeout);
  }

  async function go(args, flags) {
    const name = args.join(' ');
    if (!name) usage('Give a shot name or an address');
    const shot = findShot(name);
    if (shot && !shot.address) usage(shot.reason ?? 'This shot has no address');
    const { within, arrive, ...asked } = flags;
    const route = { address: shot?.address ?? name, flags: shot ? shotFlags(shot, asked) : asked,
      withinS: Number(within ?? timeout / 1000), arrive: arrive === true,
      ...shot && { shot: { name, seed: shot.seed, settings: shot.settings } } };
    const result = await page.evaluate(flight => globalThis.almagestVisit?.go(flight), route);
    if (!result?.ok) usage(result?.error.message ?? 'Flight by address is unavailable in this build');
    return result.value;
  }

  return async ({ name, args, flags }) => {
    await drawn();
    if (name === 'where') {
      const at = await place();
      return { at, value: { ...at } };
    }
    if (name === 'go') {
      const value = await go(args, flags);
      return { at: await place(), value };
    }
    if (name === 'view') {
      if (args.length) await show(args.join(' '));
      const at = await place();
      return { at, value: { view: at.settings.view } };
    }
    if (name === 'look') {
      if (args.length) await go(args, { within: flags.within });
      if (flags.view) await show(flags.view);
      await page.waitForFunction(() => globalThis.almagestPlace?.()?.busy === false, null,
        { timeout: flags.within ? Number(flags.within) * 1000 : timeout });
      const at = await place(), canvas = page.locator('canvas[aria-label="Universe"]');
      const bytes = flags.page === true ? await page.screenshot({ timeout }) : await canvas.screenshot({ timeout });
      return { at, value: { png: bytes.toString('base64'), width: at.settings.widthPx, height: at.settings.heightPx, view: at.settings.view } };
    }
    throw Object.assign(Error(`${name} is unavailable because this built page does not expose window.almagest tools. Open with ?tools=1 on a build that includes them, or use the development server.`), { status: 2, kind: 'missing-tool' });
  };
}
