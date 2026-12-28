export async function dispatch({key,entry,groups,rows}) {
  const {device, code} = globalThis.deviceRecord.shaders.get(key);
  const buffers = [];
  device.pushErrorScope('validation');
  let popped = false;
  try {
    const module = device.createShaderModule({label:'shader run',code});
    const pipeline = await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:entry}});
    const groupsOf = new Map();
    for (const row of rows) {
      const {group,binding,uniform,type,data} = row;
      const words = new ({f32:Float32Array,u32:Uint32Array,i32:Int32Array})[type](data);
      const size = words.byteLength;
      const usage = (uniform ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE) | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
      const buffer = device.createBuffer({size,usage});
      buffers.push(buffer);
      device.queue.writeBuffer(buffer,0,words);
      if (!groupsOf.has(group)) groupsOf.set(group,[]);
      groupsOf.get(group).push({binding,resource:{buffer}});
      const read = device.createBuffer({size,usage:GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
      buffers.push(read);
      Object.assign(row,{read,buffer,size});
    }
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass({label:'shader run'});
    pass.setPipeline(pipeline);
    for (const [group,entries] of groupsOf) {
      pass.setBindGroup(group,device.createBindGroup({layout:pipeline.getBindGroupLayout(group),entries}));
    }
    pass.dispatchWorkgroups(...groups);
    pass.end();
    for (const {buffer,read,size} of rows) encoder.copyBufferToBuffer(buffer,0,read,0,size);
    device.queue.submit([encoder.finish()]);
    popped = true;
    const error = await device.popErrorScope();
    if (error) throw Error('Check binding sizes and types. '+error.message);
    return await Promise.all(rows.map(async ({read,type})=>{
      await read.mapAsync(GPUMapMode.READ);
      return Array.from(new ({f32:Float32Array,u32:Uint32Array,i32:Int32Array})[type](read.getMappedRange()));
    }));
  } finally {
    if (!popped) await device.popErrorScope();
    for (const b of buffers) b.destroy();
  }
}
