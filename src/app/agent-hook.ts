import { pageRequest } from '../ui/agent-verbs.mjs';
import { execute, environmentOf, jsonValue } from '../ui/commands';
import { answerPlace } from '../ui/answer-place';
import type { Digicam } from '../ui/digicam';
import { findView, selectedView } from '../engine/views';
import { paintView } from '../ui/view-picture';
import { agentFrame } from '../ui/agent-frame';
import { frameInfo } from '../ui/inspect-frame';
import { pixels } from './measure/subject';

export async function askEngine(m: Digicam, words:string[],signal?:AbortSignal) {
  signal?.throwIfAborted();
  const ask=pageRequest(words),e=m.engine;
  if (!e) throw Error('Engine not ready');
  const run=(args:string[])=>execute(pageRequest(args),environmentOf(m));
  let value:unknown;
  const untilMs=performance.now()+Number(ask.flags.within ?? 180)*1000;
  if (ask.name==='watch' || ask.name==='record') {
    const rows=[];
    const env=environmentOf(m);
    for (let i=0;i<Number(ask.flags.n ?? 1);i++) {
      rows.push(await agentFrame(e,untilMs,false,()=>({index:e.session.renderer.gpu.frames,frame:structuredClone(frameInfo(e,env))}),signal));
    }
    value=rows;
  } else if (ask.name==='look') {
    if (ask.args.length) run(['go',...ask.args]);
    if (ask.flags.view) run(['view',ask.flags.view]);
    const s=e.session;
    const source=document.getElementById('galaxy-canvas') as HTMLCanvasElement;
    const overlay=document.getElementById('debug-overlay') as HTMLCanvasElement;
    const capture=agentFrame(e,untilMs,!!ask.flags.settled,()=>pixels(source),signal);
    const {data,width,height}=await capture;
    const view=findView(String(selectedView(s)))!;
    const numbers=await paintView(e,overlay) ?? (view.name==='photometric' ? {bandWavelengthsUm:s.obs.bandWavelengthsUm} : undefined);
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext('2d')!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(data),width,height),0,0);
    ctx.drawImage(overlay,0,0,width,height);
    const regions=ask.flags.describe ? (await import('../ui/picture-regions')).pictureRegions(e) : undefined;
    value={width,height,regions,view:view.name,colours:view.colours,numbers,frame:s.telemetry,png:canvas.toDataURL().split(',')[1]};
  } else value=await run(words);
  return JSON.parse(JSON.stringify({at:answerPlace(e),value:value ?? null},jsonValue));
}
