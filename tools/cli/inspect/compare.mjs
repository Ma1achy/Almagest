import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { pngBytes, readPng, writePng } from '../png.mjs';
import { profileTimes } from '../profile/index.mjs';
import { settings } from '../session/driver.mjs';
import { usage } from '../../../src/ui/verbs.mjs';

export function changes(a,b,path='') {
  if (a === b) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k =>
      changes(a[k],b[k],path ? path + '.' + k : k));
  }
  return [{ path, before:a, after:b, delta:typeof a === 'number' && typeof b === 'number' ? b-a : undefined }];
}
export async function pictures(work) {
  const server = await createServer({...settings, server:{...settings.server,middlewareMode:true}});
  try {
    const {median}=await server.ssrLoadModule('/src/app/measure/frame/stats.dev.ts');
    const { difference, differencePicture, linear, LUMA } = await server.ssrLoadModule('/src/app/measure/capture/picture.dev.ts');
    const read = file => {
      const { w:width,h:height,ch,data } = readPng(file);
      if (!width || !height || ch < 3) usage('Choose RGB or RGBA PNGs');
      const rgba = ch === 4 ? data : Uint8Array.from({length:4*width*height},(_,i) => i%4 === 3 ? 255 : data[i-(i>>2)]);
      return {width,height,data:rgba};
    };
    const write = (out, {width,height,data}) => writePng(out,width,height,data.filter((_,i)=>i%4!==3));
    return await work({read,write,difference,differencePicture,median,pngBytes,linear,LUMA,load: spec => server.ssrLoadModule(spec)});
  } finally { await server.close(); }
}
export function mapPicture({rgba,width,height},out) {
  return pictures(({write}) => {
    const data = new Uint8Array(4*width*height);
    new Uint32Array(data.buffer).set(rgba);
    write(out,{width,height,data});
  });
}
export function strip(names,out) {
  return pictures(({read,write})=>{
    const frames = names.map(read), {width:w,height} = frames[0];
    const width = w * frames.length, data = new Uint8Array(4*width*height);
    frames.forEach((frame,i)=>{
      if (frame.width !== w || frame.height !== height) usage('Use equal sizes for strip frames');
      for (let y=0; y<height; ++y) data.set(frame.data.subarray(4*y*w,4*(y+1)*w),4*(y*width+i*w));
    });
    write(out,{width,height,data});
  });
}
export async function compareHeld(files) {
  const folder = mkdtempSync(join(tmpdir(),'almagest-compare-')), pictures = files.every(f=>f.name.endsWith('.png'));
  try {
    const args = files.map(({name,bytes},i) => { const path = join(folder,i+(name.endsWith('.png') ? '.png' : '.json')); writeFileSync(path,bytes); return path; });
    const found = await compare(args,{out:pictures ? join(folder,'difference.png') : undefined});
    if (!pictures) return {value:{changes:found}};
    const {out,...value} = found;
    return {value,picture:readFileSync(out)};
  } finally { rmSync(folder,{recursive:true}); }
}
export function compare(args, {out}) {
  if (args.length === 1 && /\.png$/i.test(args[0])) return pictures(async ({read,load}) => {
    const { blackEdges } = await load('/src/app/measure/capture/picture.dev.ts'), { edges, smooth } = blackEdges(read(args[0]));
    return {edges, smooth, stepped: smooth !== null && smooth < .6};
  });
  if (args.length !== 2) usage('Give two JSON files or two PNGs, or one PNG for its edges against black');
  if (args.every(file => /\.png$/i.test(file))) return pictures(({read,write,difference,differencePicture})=>{
    const [first,second] = args.map(read), metrics = difference(first,second);
    if (!metrics.ok) usage(metrics.error.message);
    const delta = differencePicture(first,second,1);
    if (!delta.ok) usage(delta.error.message);
    out ??= 'difference.png';
    write(out,delta.value);
    return {out, ...metrics.value};
  });
  const [a,b] = args.map(file => { const data = JSON.parse(readFileSync(file,'utf8')); return data.ok === true ? data.data ?? data.result : data; });
  const result = [a,b].every(p=>p?.nodes && p?.timeDeltas) ? changes(profileTimes(a),profileTimes(b)) : changes(a,b);
  if (out) writeFileSync(out,JSON.stringify(result));
  return result;
}
