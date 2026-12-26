/** A plain panel on the bare page over the same verbs that agents ask (ui/bare-agent.ts): the frame held and stepped, a making walked step by step. */
import { heard } from '../core/spawn';

let panel: HTMLElement | undefined;

export function toggleInspect() {
  if (panel) { panel.remove(); panel = undefined; return; }
  const made = panel = document.createElement('section');
  made.style.cssText = 'position:fixed;top:8px;left:8px;bottom:56px;width:min(34em,90vw);display:flex;flex-direction:column;gap:6px;padding:8px;background:#000d;font:12px/1.4 monospace';
  const bar = document.createElement('section'), line = document.createElement('input'), text = document.createElement('pre'), picture = document.createElement('img');
  line.setAttribute('aria-label', 'Command');
  line.value = 'gen steps system:42';
  text.style.cssText = 'overflow:auto;flex:1;margin:0;white-space:pre-wrap';
  picture.style.cssText = 'max-width:100%;image-rendering:pixelated';
  picture.hidden = true;
  let making = '', step = -1;
  const ask = (words: string) => { heard(answer(words), 'The panel got no answer'); };
  const answer = async (words: string) => {
    try {
      const { value } = await window.almagest!.ask(words.trim().split(/\s+/)) as { value: { png?: string } };
      const { png, ...rest } = value ?? {};
      picture.hidden = !png;
      if (png) picture.src = 'data:image/png;base64,' + png;
      text.textContent = JSON.stringify(rest, null, 1);
    } catch (error) {
      picture.hidden = true;
      text.textContent = String((error as Error).message ?? error);
    }
  };
  const button = (label: string, press: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = press;
    bar.append(b);
  };
  const walk = (by: number) => {
    const found = /^gen steps (\S+)/.exec(line.value.trim());
    if (found?.[1] !== making) step = -1;
    making = found?.[1] ?? '';
    if (!making) { text.textContent = 'Write gen steps ADDRESS first'; return; }
    step = Math.max(0, step + by);
    ask('gen steps ' + making + ' ' + step);
  };
  button('Ask', () => { ask(line.value); });
  button('Previous step', () => walk(-1));
  button('Next step', () => walk(1));
  button('Hold frame', () => { ask('stop'); });
  button('Next pass', () => { ask('step pass'); });
  button('Buffers', () => { ask('buffer list'); });
  button('Let run', () => { ask('run'); });
  line.onkeydown = event => { if (event.key === 'Enter') ask(line.value); };
  made.append(line, bar, text, picture);
  document.body.append(made);
}
