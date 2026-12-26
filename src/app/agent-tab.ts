import { loopback } from '../ui/agent-verbs.mjs';

let stop: (()=>void) | undefined;
const randomHex=(bytes:number)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),v=>v.toString(16).padStart(2,'0')).join('');

export async function shareTab() {
  if (stop) { stop(); return; }
  const code=randomHex(4).toUpperCase(), token=randomHex(16), controller=new AbortController();
  const mark=document.createElement('button');
  mark.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483647;background:#ffdf83;color:#171918;border:2px solid #191914;padding:10px 14px;font:600 15px system-ui;cursor:pointer;pointer-events:auto';
  mark.textContent='Agent code '+code+' · Cancel';
  document.body.append(mark);
  const send=async (action:string,body:object,leave=false)=>{
    const result=await fetch(loopback+'/'+action,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      signal:leave ? undefined : controller.signal,keepalive:leave,headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,token})});
    if (!result.ok) throw Error('Agent connection refused');
    return result.json();
  };
  const close=()=>{
    if (controller.signal.aborted) return;
    stop=undefined;
    controller.abort();
    mark.remove();
    removeEventListener('pagehide',close);
    void send('leave',{},true).catch(()=>undefined);
  };
  stop=close;
  mark.onclick=close;
  addEventListener('pagehide',close);
  try {
    const hello=await send('invite',{code});
    if (!hello.connected) return close();
    mark.textContent='Agent connected · Disconnect';
    let body:object={};
    while (!controller.signal.aborted) {
      const message=await send('poll',body);
      if (message.end || controller.signal.aborted) return close();
      try { body={reply:await window.almagest!.ask(message.words,controller.signal)}; }
      catch (e) { body={error:(e as Error).message}; }
    }
  } catch {
    if (!controller.signal.aborted) mark.textContent='Cannot reach agent. Check local network access · Dismiss';
  }
}
