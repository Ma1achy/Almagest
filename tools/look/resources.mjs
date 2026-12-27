import { writeFileSync } from 'node:fs';
import { nearest, usage } from '../../src/ui/verbs.mjs';
import { decodeRows, layoutOf, textureValues } from '../../src/ui/row-decode.mjs';
export { decodeRows, layoutOf, textureValues };
export { scalar } from '../../src/ui/row-decode.mjs';

export async function resource(page,{name,args,flags},ready) {
  const [action,...parts] = args, target = parts.join(' '), buffer = name === 'buffer';
  await ready(flags);
  const list = await page.evaluate(kind => {
    const records = globalThis.deviceRecord;
    return [...records[kind+'s']].flatMap(([name,record])=>{
      const v = record.value.deref();
      return v ? [{name,usage:v.usage,readable:record.copy,...(kind==='buffer' ? {bytes:v.size} :
        {width:v.width,height:v.height,format:v.format,layers:v.depthOrArrayLayers})}] : [];
    });
  },name);
  if (action === 'list') {
    if (flags.out) writeFileSync(flags.out,JSON.stringify(list));
    return list;
  }
  if (action !== 'read') usage('Use list or read NAME');
  const item = list.find(l=>l.name===target);
  if (!item) usage(`Unknown ${name}. Try ${nearest(target,list.map(l=>l.name))}`);
  if (!item.readable) usage('Choose a copyable, single-sample resource');
  const as = flags.as ?? 'f32';
  let from = 0, size, stride, layout;
  if (buffer) {
    const {sources, table} = await page.evaluate(async name=>{
      const table = globalThis.deviceRecord.tables.get(name);
      return { table, sources:[...globalThis.deviceRecord.shaders.values()].filter(code=>code.includes('struct '+name)) };
    },as);
    layout = layoutOf(as,sources,table);
    if (!layout.size || layout.size%4) usage('Choose a fixed struct aligned to four bytes');
    const count = Math.floor(item.bytes/layout.size);
    const [a,b] = flags.rows ? flags.rows.split(':').map(Number) : [0,Math.min(count,64)];
    if (!b || b > count) usage('Choose --rows within 0:'+count);
    from = a*layout.size;
    size = (b-a)*layout.size;
  } else {
    if (!/\.(png|f32)$/i.test(flags.out ?? '')) usage('Use --out FILE.png or FILE.f32');
    const raw = /^(r|rg|rgba|bgra)(8|16|32)(float|unorm|uint|sint)(-srgb)?$/.exec(item.format);
    if (!raw) usage('Choose an unpacked colour texture');
    stride = item.width * raw[1].length * +raw[2]/8;
    size = Math.ceil(stride/256)*256*item.height;
  }
  const base64 = await page.evaluate(async ({item,buffer,flags,size,stride,from})=>{
    const state = globalThis.deviceRecord;
    const record = (buffer ? state.buffers : state.textures).get(item.name);
    const device = record?.device, source = record?.value.deref();
    if (!source || size>device.limits.maxBufferSize) throw Error('Resource expired or too large. List again and select fewer rows');
    const stage = device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const bytesPerRow = stride && size/item.height;
    const copy = enc => buffer ? enc.copyBufferToBuffer(source,from,stage,0,size) :
      enc.copyTextureToBuffer({texture:source},{buffer:stage,bytesPerRow},[item.width,item.height]);
    try {
      if (flags.before || flags.after) {
        state.capture = {before:flags.before,after:flags.after,copy};
        const session = window.__interface.digicam.engine.session;
        if (state.pause) state.pause = true;
        session.scriptedRafActive = false;
        session.markDirty();
        const until = performance.now()+1000*Number(flags.within ?? 30);
        while (state.capture && performance.now()<until) await new Promise(requestAnimationFrame);
        if (state.capture) throw Error('Pass did not run. Try a label from profile frame');
      } else {
        const enc = device.createCommandEncoder();
        copy(enc);
        device.queue.submit([enc.finish()]);
      }
      await stage.mapAsync(GPUMapMode.READ);
      const raw = new Uint8Array(stage.getMappedRange());
      const bytes = buffer ? raw : new Uint8Array(stride*item.height);
      if (!buffer) for (let y=0;y<item.height;y++) bytes.set(raw.subarray(y*bytesPerRow,y*bytesPerRow+stride),y*stride);
      let text = '';
      for (let i=0;i<bytes.length;i+=8192) text += String.fromCharCode(...bytes.subarray(i,i+8192));
      return btoa(text);
    } finally { state.capture = undefined; stage.destroy(); }
  },{item,buffer,flags,size,stride,from});
  const bytes = Uint8Array.from(Buffer.from(base64,'base64')).buffer;
  if (buffer) {
    const first=from/layout.size, count=Math.floor(item.bytes/layout.size), end=first+size/layout.size;
    const result = { ...item, as, first, shape:[count], rowBytes:layout.size,
      omitted:count-(end-first), nextRows:end<count ? end+':'+Math.min(count,end+end-first) : null, ...decodeRows(bytes,layout) };
    if (flags.out) writeFileSync(flags.out,JSON.stringify(result));
    return result;
  }
  const {values,channels,nonFinite} = textureValues(bytes,item.format);
  if (flags.out.endsWith('.f32')) writeFileSync(flags.out,Buffer.from(values.buffer));
  else {
    const png = await page.evaluate(({pixels,channels,item})=>{
      const c = document.createElement('canvas'); c.width=item.width; c.height=item.height;
      const ctx = c.getContext('2d'), image = ctx.createImageData(c.width,c.height);
      for (let i=0;i<pixels.length/channels;i++) {
        for (let k=0;k<3;k++) image.data[4*i+k] = 255*(pixels[i*channels+(channels===1 ? 0 : item.format.startsWith('bgra') ? 2-k : k<channels ? k : 0)] ?? 0);
        image.data[4*i+3] = 255;
      }
      ctx.putImageData(image,0,0);
      return c.toDataURL().split(',')[1];
    },{pixels:[...values],channels,item});
    writeFileSync(flags.out,Buffer.from(png,'base64'));
  }
  return { ...item, channels, nonFinite, out:flags.out };
}
