import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const POSE = new Set(['tp', 'turn', 'lens', 'orbit', 'walk', 'set']);

export function shotPlan(plan) {
  if (!plan || !Number.isSafeInteger(plan.seed) || plan.seed < 0 || typeof plan.address !== 'string' || !plan.address.includes('/') || !Number.isFinite(plan.seconds)) {
    return { ok: false, error: { kind: 'missing-shot', reason: 'Give a shot JSON file with seed, address and seconds.' } };
  }
  const camera = plan.camera ?? [];
  if (!Array.isArray(camera) || camera.some(words => !Array.isArray(words) || !POSE.has(words[0]) || words.some(word => typeof word !== 'string') ||
      words[0] === 'set' && !words[1]?.startsWith('camera.'))) {
    return { ok: false, error: { kind: 'wrong-camera-plan', reason: 'Give camera commands as arrays of command words.' } };
  }
  return { ok: true, value: { seed: plan.seed, address: plan.address, seconds: plan.seconds, camera, change: plan.change } };
}

async function capture({ view, device, size, plan, file }) {
  const local = path => pathToFileURL(join(process.cwd(), path)).href;
  const [{ start }, { parse }] = await Promise.all([import(local('tools/cli/session/driver.mjs')), import(local('src/ui/verbs.mjs'))]);
  const open = ['open', '--on', device, '--seed', String(plan.seed), '--size', size];
  if (plan.change) open.push('--change', plan.change);
  const host = await start(parse(open));
  try {
    const ask = (...words) => host.run(parse(words));
    await ask('go', plan.address, '--arrive');
    const clock = await ask('time');
    if (clock.seconds !== plan.seconds) await ask('time', 'set', String(plan.seconds));
    for (const words of plan.camera) await ask(...words);
    const selected = await ask('view', view);
    const state = await ask('state'), universe = await ask('seed');
    const { widthPx, heightPx, ...pose } = state.camera;
    const look = await ask('look', '--out', file, '--settled');
    const at = await host.context?.();
    const placed = !plan.address.includes('>') || at?.address?.includes('>') ? at?.address : undefined;
    const stamp = look.capture ?? { view: selected.after, seed: universe.universe, address: placed, moment: at?.moment, camera: pose };
    if (stamp.address && stamp.address !== plan.address || stamp.seed !== plan.seed) {
      return { ok: false, error: { kind: 'capture-address', reason: 'The captured address or seed differs from the shot.', wanted: plan, stamp } };
    }
    try {
      const why = await ask('why', plan.address);
      const laws = why.steps?.slice().reverse().map(({ stage, numbers, reasons, fault }) => ({ law: stage, value: { numbers, reasons, fault } }));
      return { ok: true, value: { file, stamp, laws } };
    } catch (error) {
      return { ok: true, value: { file, stamp, traceFault: { kind: 'trace-unavailable', reason: String(error), next: `why ${JSON.stringify(plan.address)}` } } };
    }
  } finally { await host.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log = console.info = console.debug = console.error;
  try {
    const asked = JSON.parse(readFileSync(0, 'utf8'));
    const result = await capture(asked);
    process.stdout.write(JSON.stringify(result) + '\n');
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: { kind: 'capture-failed', reason: String(error) } }) + '\n');
    process.exitCode = error.status ?? 1;
  }
}
