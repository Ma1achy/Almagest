import { cameraViewKey } from '../../engine/render/camera/flight/state';
import { heard } from '../../core/workers/spawn';
import { formatFactLines } from '../../session/inquiry/cause-panel';
import { readFacts, type ExplainedFacts } from '../../session/inquiry/facts/verb';
import type { Picked } from '../../session/inquiry/pick';
import type { BareSession } from '../../session';
import type { Plug } from '../../session/plug/contract';
import { sayFault } from '../../session/plug/register';
import { pointerReading } from './point-reading';
import { PanelBox } from './page.dev';

const pointer: Plug = { id: 'cause-panel', name: 'Causes', ticket: 'debug-pixel', reads: ['facts'] };

export function causesAtPointer(visit: BareSession, canvas: HTMLCanvasElement) {
  const panel = new PanelBox();
  let on = false, pending = false, at: readonly [number, number] | undefined;
  let previous = '';
  const wanted = (point: readonly [number, number]) =>
    JSON.stringify([point, cameraViewKey(visit.camera), visit.address, String(visit.clock.now), visit.kept?.store.version]);
  function report(facts: ExplainedFacts | null, note?: string) {
    if (facts) pointerReading.set(visit, facts);
    else pointerReading.delete(visit);
    if (!on || !at) { panel.show('', undefined); return; }
    const rows = facts?.numbers.map(({ what, value, unit }) => ({ label: what, value, unit })) ?? [];
    panel.show(facts?.name.name ?? 'Under the pointer', {
      rows, note: facts ? formatFactLines(facts).join('\n') : note,
    });
  }
  function ask() {
    const { flat } = visit, point = at;
    if (!on || !point || pending || !flat?.answer || visit.held) return;
    const key = wanted(point);
    if (key === previous) return;
    previous = key;
    pending = true;
    const query = flat.inquire({ of: 'what', at: point });
    visit.markDirty();
    heard(query.then(async reply => {
      if (at !== point || !on || key !== wanted(point)) return;
      if (!reply.ok) { report(null, reply.error.say); return; }
      if (!reply.value) { report(null, 'No reading at this point'); return; }
      const { take } = await visit.faces();
      const pick = reply.value as Picked, address = pick.hit?.place;
      if (!address) { report(null, 'No addressed place at this point'); return; }
      const told = await readFacts(take(pointer), { address, moment: pick.moment }, '');
      if (at !== point || !on || key !== wanted(point)) return;
      if (!told.ok) report(null, sayFault(told.error));
      else report(told.value);
    }).finally(() => {
      pending = false;
      ask();
    }), 'Causes under the pointer could not be read');
  }
  canvas.addEventListener('pointermove', event => {
    at = [event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio];
    ask();
  });
  canvas.addEventListener('pointerleave', () => { at = undefined; previous = ''; report(null); });
  return {
    frame: ask,
    toggle() {
      on = !on;
      previous = '';
      if (on) ask();
      else report(null);
      return on;
    },
  };
}
