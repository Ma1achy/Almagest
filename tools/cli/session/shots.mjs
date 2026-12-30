import { usage } from '../../../src/ui/verbs.mjs';
import shots from '../../../src/session/flight/shots.json' with { type: 'json' };
import { parse } from '../words.mjs';

export const shotList = () => Object.entries(shots).map(([name, record]) => ({ name, ...record }));

export function shotNamed(name) {
  if (!Object.hasOwn(shots, name)) usage('Unknown shot ' + name + '. Run shots for the names');
  return { name, ...shots[name] };
}

export function shotStart(shot) {
  return { seed: String(shot.seed), change: Object.entries(shot.settings).map(([name, value]) => name + '=' + value).join(','), size: shot.size ?? '960x600' };
}

export function shotFlight(shot, within, arrive = false) {
  const { address, date, eye, lensDeg } = shot;
  const flags = {
    [typeof date === 'string' ? 'ticks' : 'at']: date, within, lens: lensDeg,
    distance: eye.distanceM, height: eye.heightM, aim: eye.aimDeg?.join(','), spot: eye.spotDeg?.join(','),
  };
  return parse(['go', address, ...arrive ? ['--arrive'] : [], ...Object.entries(flags)
    .filter(([, value]) => value !== undefined && value !== null).map(([name, value]) => '--' + name + '=' + value)]);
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
          const eye = await twin.run(shotFlight(shot, within, true));
          const matches = eye.address === shot.address;
          const grounded = shot.eye.heightM !== undefined || shot.eye.spotDeg || shot.address.includes('>ground ');
          const outside = grounded ? eye.clearanceM > 0 : eye.clearanceM === undefined || eye.clearanceM > 0;
          rows.push({ name: shot.name, address: shot.address, moment: eye.moment, clearanceM: eye.clearanceM,
            state: matches && outside ? 'checked' : 'failed', ...(!matches || !outside) && { reason: 'The addressed eye did not reach the target above the solid surface' } });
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
