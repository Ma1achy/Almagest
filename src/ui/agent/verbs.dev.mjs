import { parse, usage, verbs } from '../verbs.mjs';

export const livePage='https://ma1achy.github.io/Almagest/engine/';
export const loopback='http://127.0.0.1:47321';
export function pageUrl(name) {
  if (name==='live' || name===livePage) return livePage;
  if (name==='local') return name;
  let url;
  try { url=new URL(name); } catch { usage('Use --page live, local, built or a loopback URL'); }
  if (!['http:','https:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) usage('Choose the published engine or a local build on loopback');
  return url.href;
}

export function pageRequest(words) {
  if (!Array.isArray(words) || !words.length || words.some(w=>typeof w!=='string' || w.length>65536)) usage('Give a verb and string arguments');
  const ask=parse(words), {name,args,flags}=ask;
  const verb = verbs.find(v => v.name === name);
  if (!verb.bare || ['file','out','session','with','page','built','scene','previous','on','schema','size','band','march'].some(k => k in flags && !(k === 'band' && name !== 'look' && verb.options && k in verb.options)) ||
      name==='stats' && args.length || name==='gen' && args[0]==='diff' && args.slice(1).some(x=>!/^\d+$/.test(x)))
    usage('Choose an engine verb without file, device or page options');
  return ask;
}
export function pageWords({name,args,flags}) {
  const words=[name,...args];
  const format = flags.format ?? (name === 'texture' && args[0] === 'read' && flags.out?.endsWith('.f32') ? 'f32' : undefined);
  for (const [k,v] of Object.entries(flags)) {
    if (['json','soft','on','page','built','session','scene','out','size','previous','march','format'].includes(k)) continue;
    words.push('--'+k+(v===true?'':'='+v));
  }
  if (format !== undefined) words.push('--format=' + format);
  pageRequest(words);
  return words;
}
