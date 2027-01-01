import type { BareSteer } from '../../app/flight/steer';
import type { BareSession } from '../../session/index';
import type { AgentVisit } from '../../session/agent-tools/visit';
import { clearHistory, copyHistory, history } from './history.dev';
import { check, read, set } from './more.dev';
import { lateness } from './settled';
import { statusOf } from './subjects/status.dev';

function controls() {
  return Array.from(document.querySelectorAll('button,select,input')).map(node => {
    const c = node as HTMLSelectElement;
    return { name: c.getAttribute('aria-label') ?? c.textContent, kind: c.tagName.toLowerCase(), value: c.value || undefined,
      options: c.options ? Array.from(c.options, o => ({ value: o.value, label: o.textContent })) : undefined,
      disabled: c.disabled, hidden: c.hidden };
  });
}

export function agentVisit(session: BareSession, state: () => object, frame: () => object, steer: () => Promise<BareSteer>): AgentVisit {
  const root = () => {
    const { late } = lateness(session);
    return { ...state(), frame: frame(), late, settled: !late.length };
  };
  return {
    state, status: () => statusOf(session), history, copyHistory, clearHistory,
    page: () => ({ status: document.querySelector('output')?.textContent ?? '', controls: controls() }),
    read: path => read(session, root(), path),
    check: condition => check(root(), condition),
    set: async (path, value) => set(session, await steer(), path, value),
  };
}
