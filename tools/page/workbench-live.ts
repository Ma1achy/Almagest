// What of the workbench needs the development server: change of source in the running page, and commands sent through it.
import type { Request, workbench } from '../../src/app/workbench.dev';
import { heard } from '../../src/core/spawn';
import { sceneSources } from '../../src/engine/renderer';
import * as surface from '../../src/engine/surface/pipes';
import type { RendererSession } from '../../src/session/renderer-session';
import type { Edit } from './hot';

export function live(session: RendererSession, bench: ReturnType<typeof workbench>) {
  const hot = import.meta.hot!;
  let edits = Promise.resolve(), previous = { surface, sceneSources };
  hot.on('almagest:edit', (edit: Edit) => {
    edits = edits.then(async () => {
      const { reload } = await import('./reload');
      previous = await reload(session, edit, previous);
      bench.show('');
    }).catch(e => bench.error(`${edit.file} · ${e}`));
  });
  const focus = () => hot.send('almagest:focus');
  focus();
  window.addEventListener('focus', focus);
  hot.on('almagest:command', (c: Request) => {
    heard(bench.command(c).then(result => hot.send('almagest:answer', result), e => {
      bench.error(e);
      hot.send('almagest:answer', { error: String(e) });
    }), 'Development command failed');
  });
}
