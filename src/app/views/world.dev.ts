import { DEFAULT_DEPTH_BAR, MAX_DEPTH_BAR, MIN_DEPTH_BAR } from '../../makers/land/weather/giant/mean';
import type { visitBar } from '../flight/bar';
import type { BareSession } from '../../session';
import { changeWorldView } from '../../session/inquiry/world-view.dev';

export function worldControls(visit: BareSession, { bar, button }: ReturnType<typeof visitBar>) {
  const view = visit.worldView;
  const causes = button('World causes', () => {
    const changed = changeWorldView(view, ['causes', view.showCauses ? 'off' : 'on']);
    if (!changed.ok) status.textContent = changed.error.say;
    else if (changed.value.showCauses && !visit.travel?.target) status.textContent = 'Choose a world to see its causes';
    else status.textContent = '';
    refresh();
  });
  const form = document.createElement('form'), label = document.createElement('label');
  const pressure = document.createElement('input'), apply = document.createElement('button');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  pressure.type = 'number';
  pressure.required = true;
  pressure.min = String(MIN_DEPTH_BAR);
  pressure.max = String(MAX_DEPTH_BAR);
  pressure.step = 'any';
  label.append('Giant pressure (bar) ', pressure);
  apply.textContent = 'Set pressure';
  form.append(label, apply);
  bar.append(form, status);
  form.onsubmit = event => {
    event.preventDefault();
    const changed = changeWorldView(view, ['depth', pressure.value]);
    status.textContent = changed.ok ? '' : changed.error.say;
    refresh();
  };
  let shown: number | undefined;
  function refresh() {
    causes.setAttribute('aria-pressed', String(view.showCauses));
    const bar = view.depthBar ?? DEFAULT_DEPTH_BAR;
    if (shown !== bar) {
      pressure.value = String(bar);
      shown = bar;
    }
  }
  refresh();
  return refresh;
}
