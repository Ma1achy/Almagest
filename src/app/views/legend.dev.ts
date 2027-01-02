import type { BareSession } from '../../session/index';
import type { bareControls } from './controls.dev';
import { viewKey } from './key.dev';
import { PanelBox } from './page.dev';
import { Handles } from './handles.dev';
import { limiting } from '../../engine/render/views/limits.dev';

export function viewLegend(session: BareSession, { bar, key: list, view }: ReturnType<typeof bareControls>) {
  const box = new PanelBox(), handles = new Handles(bar, session.viewing, () => { session.markDirty(); });
  let written = '';
  return () => {
    const readings = session.look?.readings() ?? [], [main] = readings;
    box.show(main?.label ?? '', main?.panel);
    handles.show(!!main?.unit || limiting(session.viewing), session.look?.census);
    const shown = view(), rows = shown && shown.id !== 'none' ? viewKey(shown, session.flat?.answer?.groundLevels, readings) : [], text = JSON.stringify(rows);
    if (text === written) return;
    written = text;
    list.replaceChildren(...rows.map(({ label, colour }) => {
      const row = document.createElement('li'), sign = document.createElement('i');
      sign.style.background = colour ?? 'none';
      row.append(sign, label);
      return row;
    }));
  };
}
