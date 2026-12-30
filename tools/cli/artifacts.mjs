import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { asText, usage } from '../../src/ui/verbs.mjs';

export const encode = asText;

export function save(bytes,format,out,shape,register) {
  const raw=Buffer.from(bytes);
  const file=out ?? '.almagest-'+createHash('sha256').update(raw).digest('hex')+'.'+format;
  if (out) writeFileSync(file,raw);
  else {
    try { writeFileSync(file,raw,{flag:'wx',mode:0o600}); }
    catch (e) {
      if (e.code!=='EEXIST' || !lstatSync(file).isFile() || !readFileSync(file).equals(raw)) throw e;
    }
  }
  register?.(file,raw);
  return {file,bytes:raw.length,format,shape,read:'read --file FILE --offset BYTE --count BYTES, or MCP read. Decode base64 and continue at next.'};
}

function table(result,format) {
  const {fields,rows}=result;
  const values=row=>Array.isArray(row) ? row : fields.map(k=>row[k]);
  if (format==='csv') {
    const quote=value=>'"'+String(typeof value==='object' ? encode(value) : value).replaceAll('"','""')+'"';
    return [fields,...rows.map(values)].map(row=>row.map(quote).join(',')).join('\n')+'\n';
  }
  if (format==='f32') {
    const bytes=Buffer.alloc(rows.length*fields.length*4);
    let i=0;
    for (const row of rows) for (const value of values(row)) {
      if (typeof value!=='number' && !['NaN','Infinity','-Infinity'].includes(value)) usage('Use --fields with numeric columns only for f32');
      bytes.writeFloatLE(Number(value),4*i++);
    }
    return bytes;
  }
  return encode(result);
}

export async function compact(ask,result,register,details) {
  const {name,flags}=ask;
  if (name==='record' && result?.files) return { data: result };
  if (name==='map' && typeof result?.svg==='string') {
    const {svg,...data}=result;
    if (flags.out && !flags.out.endsWith('.svg')) usage('Use --out FILE.svg for a body field map');
    const picture=save(svg,'svg',flags.out,[data.height,data.width],register);
    return {data:{...data,image:picture},pictures:[{file:picture.file,legend:data.field}]};
  }
  const format=name==='dump' ? flags.as ?? 'json' : 'json';
  const out=['bench','proof','dump','survey','record','watch','doctor','stats','diff'].includes(name) ? flags.out : undefined;
  if (format==='png') {
    if (!result.measures || result.fields.length!==1 || result.shape[0]!==1) usage('Use --fields with one field on a line, plane or sphere for PNG');
    const {fieldPicture}=await import('./inspect/evidence.mjs');
    const {bytes,legend}=await fieldPicture(result);
    const file=save(bytes,'png',out,result.shape,register);
    const numbers=save(encode(result),'json',undefined,result.shape,register);
    return {data:{...preview(result),numbers,image:file},pictures:[{file:file.file,legend}]};
  }
  if (['help','schema','see','hand','faults'].includes(name) || name==='read' && result?.base64!==undefined) return {data:result};
  const raw=encode(details ? {...result,...details} : result);
  const large=Buffer.byteLength(raw)>8192 || details?.findings?.length>12;
  if (!large && !out && format==='json' && name!=='record') return {data:result};
  const shape=result?.shape ?? [result?.rows?.length ?? result?.length ?? Object.keys(result ?? {}).length];
  const artifact=save(format==='json' ? raw : table(result,format),format,out,shape,register);
  if (format==='f32') artifact.layout='little-endian float32, row major, fields interleaved';
  if (name === 'proof' && result.rows) {
    const { rows, lines, ...rest } = result;
    return { data: { ...rest, lines, artifact, rows: rows.map(({ name, verdict, elapsedMs, evidence }, index) =>
      ({ name, verdict, elapsedMs, evidence: encode(evidence).length < 1024 ? evidence : { at: 'rows[' + index + '].evidence' } })) } };
  }
  if (name === 'watch' && result.lines) {
    const { kind, source, lines, causes, unavailable, overhead, overMs } = result;
    return { data: { kind, source, lines, causes, unavailable, overhead, overMs, artifact, omitted: result.rows.length } };
  }
  if (name === 'doctor' && result.checks) {
    const { lines, checks, ...rest } = result;
    return { data: { ...rest, lines, checks: checks.map(({ of, state }) => ({ of, state })), artifact } };
  }
  if (name === 'bench' && result.readings) {
    const { readings, comparison, rows, lines, ...meta } = result;
    const shown = comparison?.filter(row => row.verdict === 'real');
    return { data: { ...meta, artifact, lines: lines.slice(0, 18), ...(shown ? { real: shown.slice(0, 12), changes: comparison.length } : { rows: rows.map(({place, motion}) => ({place, motion})) }) } };
  }
  const data=preview(result);
  if (Buffer.byteLength(encode(data))>8192) {
    const rows=result?.rows ?? result;
    const {kind,fields,measures,marks,description,view,colours}=result;
    const first=measures && Object.keys(measures)[0];
    return {data:{artifact,shape,kind,view,colours,fields,marks,coverage:description?.coverage?.slice(0,4),
      coverageOmitted:description?.coverage && Math.max(0,description.coverage.length-4),
      measures:first && {[first]:measures[first]},measuresOmitted:first && Object.keys(measures).length-1,
      omitted:Array.isArray(rows)?rows.length:undefined,preview:raw.slice(0,512),omittedCharacters:raw.length-512}};
  }
  return {data:{...data,artifact}};
}
function preview(result) {
  const rows=Array.isArray(result) ? result : result?.rows;
  if (Array.isArray(rows)) {
    const count=Math.min(4,rows.length);
    return {...Array.isArray(result)?{}:result,rows:rows.slice(0,count),omitted:rows.length-count};
  }
  if (typeof result==='string') return {preview:result.slice(0,512),omittedCharacters:result.length-Math.min(result.length,512)};
  return result && typeof result==='object' ? {...result} : {value:result};
}
