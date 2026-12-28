import { noteFault, heard } from '../core/workers/spawn';
import { attemptAsync, failed, succeeded, unhandled, type Result } from '../core/result';
import { loopback } from '../ui/agent/verbs.dev.mjs';

let stop: (()=>void) | undefined;
const randomHex=(bytes:number)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),v=>v.toString(16).padStart(2,'0')).join('');

export async function shareTab() {
  if (stop) { stop(); return; }
  const code=randomHex(4).toUpperCase(), token=randomHex(16), controller=new AbortController();
  const mark=document.createElement('button');
  mark.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483647;background:#ffdf83;color:#171918;border:2px solid #191914;padding:10px 14px;font:600 15px system-ui;cursor:pointer;pointer-events:auto';
  mark.textContent='Agent code '+code+' · Cancel';
  document.body.append(mark);
  type Fault = { kind: 'offline'; cause: unknown } | { kind: 'refused'; status: number }
    | { kind: 'unreadable'; cause: unknown } | { kind: 'closed' };
  type Reply = { connected?: boolean; end?: boolean; words?: string[] };
  const send = async (action: 'invite' | 'poll' | 'leave', body: object): Promise<Result<Reply, Fault>> => {
    const leave = action === 'leave';
    const sent = await attemptAsync(() => fetch(loopback + '/' + action, {
      method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: leave ? undefined : controller.signal, keepalive: leave, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, token }),
    }), (cause): Fault => !leave && controller.signal.aborted ? { kind: 'closed' } : { kind: 'offline', cause });
    if (!sent.ok) return sent;
    if (!sent.value.ok) return failed({ kind: 'refused', status: sent.value.status });
    if (leave) return succeeded({});
    const reply = await attemptAsync(() => sent.value.json() as Promise<Reply>, cause => ({ kind: 'unreadable', cause } as const));
    if (!reply.ok) return reply;
    const data = reply.value;
    if (!data || data.end !== true && (action === 'invite' ? typeof data.connected !== 'boolean' :
      !(Array.isArray(data.words) && data.words.every(word => typeof word === 'string')))) {
      return failed({ kind: 'unreadable', cause: 'Unexpected agent reply' });
    }
    return reply;
  };
  const tell = (error: Fault, leaving = false) => {
    let text: string;
    switch (error.kind) {
      case 'closed': return;
      case 'refused': text = 'Agent connection refused (' + error.status + ')'; break;
      case 'offline': text = 'Cannot reach agent. Check local network access'; break;
      case 'unreadable': text = 'The agent reply could not be read'; break;
      default: return unhandled(error);
    }
    if (leaving) noteFault('Could not disconnect from the agent', text);
    else if (!controller.signal.aborted) mark.textContent = text + ' · Dismiss';
  };
  const close=()=>{
    if (controller.signal.aborted) return;
    stop=undefined;
    controller.abort();
    mark.remove();
    removeEventListener('pagehide',close);
    heard(send('leave', {}).then(result => {
      if (!result.ok) tell(result.error, true);
    }), 'Could not disconnect from the agent');
  };
  stop=close;
  mark.onclick=close;
  addEventListener('pagehide',close);
  const hello = await send('invite', { code });
  if (!hello.ok) return tell(hello.error);
  if (!hello.value.connected) return close();
  mark.textContent = 'Agent connected · Disconnect';
  let body: object = {};
  while (!controller.signal.aborted) {
    const message = await send('poll', body);
    if (!message.ok) return tell(message.error);
    if (message.value.end || controller.signal.aborted) return close();
    const reply = await attemptAsync(() => window.almagest!.ask(message.value.words!, controller.signal),
      cause => ({ kind: 'command', cause } as const));
    body = reply.ok ? { reply: reply.value } : { error: String(reply.error.cause) };
  }
}
