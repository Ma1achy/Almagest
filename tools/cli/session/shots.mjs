import { usage } from '../../../src/ui/verbs.mjs';
import shots from '../../../src/session/flight/shots.json' with { type: 'json' };
import { shotFlags } from '../../../src/session/flight/shot-flags.dev.mjs';
import { parse } from '../words.mjs';

export const shotList = () => Object.entries(shots).map(([name, record]) => ({ name, ...record }));
export const findShot = name => Object.hasOwn(shots, name) ? { name, ...shots[name] } : undefined;

export function shotNamed(name) {
  return findShot(name) ?? usage('Unknown shot ' + name + '. Run shots for the names');
}

export const universeOf = ({ seed, settings }) => ({ ...seed !== null && { seed: String(seed) }, change: Object.entries(settings).map(([name, value]) => name + '=' + value).join(',') });

export function shotStart(shot) {
  return { ...universeOf(shot), size: shot.size ?? '960x600', ...shot.view && { view: shot.view } };
}

export function shotFlight(shot, within, arrive = false) {
  const flags = shotFlags(shot, within === undefined ? {} : { within });
  return parse(['go', shot.address, ...arrive ? ['--arrive'] : [], ...Object.entries(flags)
    .map(([name, value]) => '--' + name + '=' + value)]);
}

export async function checkShots(names, open, within) {
  const selected = names.length ? names.map(shotNamed) : shotList();
  const rows = [];
  const groups = new Map();
  for (const shot of selected) {
    if (shot.reason) { rows.push({ name: shot.name, address: shot.address, state: 'unresolved', reason: shot.reason }); continue; }
    const key = JSON.stringify(shotStart(shot));
    const group = groups.get(key) ?? [];
    group.push(shot);
    groups.set(key, group);
  }
  for (const [setup, group] of groups) {
    let twin;
    try {
      twin = await open(JSON.parse(setup));
      for (const shot of group) {
        try {
          const began = performance.now();
          const eye = await twin.run(shotFlight(shot, within, true));
          const arrivalMs = performance.now() - began;
          const frame = await twin.run(parse(['frame']));
          const picture = frame.numbers && { chosen: frame.chosen, patches: frame.numbers.patches,
            things: frame.numbers.things, late: frame.late, errors: frame.errors };
          const matches = eye.address === shot.address || eye.address?.split('>')[0] === shot.address;
          const grounded = shot.eye.heightM !== undefined || shot.eye.spotDeg || shot.address.includes('>ground ');
          const outside = grounded ? eye.clearanceM > 0 : eye.clearanceM === undefined || eye.clearanceM > 0;
          const fault = eye.clearanceFault;
          const reason = fault?.what ?? fault?.says ?? fault?.why ?? fault?.face;
          rows.push({ name: shot.name, address: eye.address, moment: eye.moment, clearanceM: eye.clearanceM, arrivalMs, ...picture && { picture },
            ...fault && { clearanceFault: fault },
            state: matches && outside && !fault ? 'checked' : 'failed',
            ...fault ? { reason: 'Ground clearance could not be measured. ' + (reason ?? fault.kind) }
              : (!matches || !outside) && { reason: 'The addressed eye did not reach the target above the solid surface' } });
        } catch (error) {
          rows.push({ name: shot.name, address: shot.address, state: 'failed', reason: error.message });
        }
      }
    } catch (error) {
      for (const shot of group) rows.push({ name: shot.name, address: shot.address, state: 'failed', reason: error.message });
    } finally { await twin?.close(); }
  }
  const failed = rows.filter(row => row.state === 'failed').length;
  return { rows, failed: failed > 0, ...failed && { error: 'Failed to verify ' + failed + ' shot addresses or eye positions' } };
}
