import { parse, usage, verbs } from './verbs.mjs';

export const livePage='https://ma1achy.github.io/Almagest/engine/';
export const loopback='http://127.0.0.1:47321';
export function pageUrl(name) {
  if (name==='live' || name===livePage) return livePage;
  if (name==='local') return name;
  let url;
  try { url=new URL(name); } catch { usage('Use --page live, local or a loopback URL'); }
  if (!['http:','https:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) usage('Choose the published engine or a local build on loopback');
  return url.href;
}

const pageCommands=new Set(['help','state','where','read','check','go','goto','turn','lens','orbit','walk','tp','speed','time',
  'changes','undo','redo','watch','record','seed','view','views','set','near','lod','frame','pixel','gen','physics','doctor','survey','dump','look','stats','fps']);
export function pageRequest(words) {
  if (!Array.isArray(words) || !words.length || words.some(w=>typeof w!=='string' || w.length>65536)) usage('Give a verb and string arguments');
  const ask=parse(words), {name,args,flags}=ask;
  if (!(flags.bare ? verbs.find(v=>v.name===name).bare : pageCommands.has(name)) || ['file','out','session','with','page','scene','previous','on','schema','size','band','march'].some(k=>k in flags) ||
      name==='stats' && args.length || name==='gen' && args[0]==='diff' && args.slice(1).some(x=>!/^\d+$/.test(x)))
    usage('Choose an engine verb without file, device or page options');
  return ask;
}
export function pageWords({name,args,flags}) {
  const words=[name,...args];
  for (const [k,v] of Object.entries(flags)) {
    if (['json','soft','on','page','session','scene','out','size','previous','march'].includes(k)) continue;
    words.push('--'+k+(v===true?'':'='+v));
  }
  pageRequest(words);
  return words;
}
