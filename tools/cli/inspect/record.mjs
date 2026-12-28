export function recordDevice() {
  const buffers = new Map(), textures = new Map(), shaders = new Map();
  const state = globalThis.deviceRecord = { buffers, textures, shaders, jobs:[], longTasks:[], tables:new Map(), errors:[] };
  const unique = (map, name) => {
    if (!map.has(name)) return name;
    let index = 2;
    while (map.has(name + '#' + index)) index++;
    return name + '#' + index;
  };
  const device = GPUDevice.prototype;
  const createModule = device.createShaderModule;
  device.createShaderModule = function(d) {
    const label = d.label || 'shader';
    if (![...shaders.values()].some(row => row.code === d.code && row.device === this)) {
      shaders.set(unique(shaders,label), {code:d.code, device:this});
    }
    return createModule.call(this,d);
  };
  for (const [method, map, Type] of [['createBuffer',buffers,GPUBuffer],['createTexture',textures,GPUTexture]]) {
    const make = device[method], destroy = Type.prototype.destroy, names = new WeakMap();
    device[method] = function(d) {
      const copy = map === buffers ? !(d.usage & GPUBufferUsage.MAP_READ) :
        (d.sampleCount ?? 1) === 1 && !d.format.startsWith('depth') && !d.format.startsWith('stencil');
      const usage = !copy ? d.usage : d.usage | (map === buffers ? GPUBufferUsage.COPY_SRC : GPUTextureUsage.COPY_SRC);
      const value = make.call(this,{...d,usage});
      const name = unique(map,d.label || (map === buffers ? 'buffer' : 'texture'));
      names.set(value,name);
      map.set(name,{device:this, value:new WeakRef(value), copy});
      return value;
    };
    Type.prototype.destroy = function() { map.delete(names.get(this)); return destroy.call(this); };
  }
  const supplied = new WeakMap(), send = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function(call,...rest) {
    if (call?.job && (call.source || call.job.land) && call.id !== undefined) {
      if (!supplied.has(this)) {
        const pending = new Map();
        supplied.set(this,pending);
        this.addEventListener('message',({data})=>{
          const task = pending.get(data?.id);
          if (!task) return;
          pending.delete(data.id);
          state.jobs.push({...task, elapsedMs:performance.now()-task.startMs,workerMs:data.workerMs ?? data.ms,error:data.error});
        });
      }
      supplied.get(this).set(call.id,{maker:call.source ?? 'ground',job:call.source ? call.job : 'page',startMs:performance.now()});
    }
    return send.call(this,call,...rest);
  };
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) state.longTasks.push({startMs:entry.startTime,durationMs:entry.duration});
  }).observe({type:'longtask'});
}

export function timeJobs(scope) {
  const receive = scope.onmessage, send = scope.postMessage.bind(scope);
  let start;
  scope.onmessage = function(event) {
    start = performance.now();
    return receive.call(this,event);
  };
  scope.postMessage = (reply,...rest) => send({...reply,workerMs:performance.now()-start},...rest);
}

export function recordTables(code) {
  const end = 'this.rows = rows;';
  if (!code.includes(end)) throw Error('Update the CLI table hook for the Table constructor');
  return code.replace(end,end+' globalThis.deviceRecord?.tables.set(prefix,this);');
}

export function watchPipelines(device,record) {
  const pending = record.pending = new Map();
  for (const name of ['createComputePipelineAsync','createRenderPipelineAsync']) {
    const build = device[name];
    device[name] = async function(description) {
      const label = description.label || description.compute?.entryPoint || description.vertex?.entryPoint || 'unlabelled';
      const token = {};
      pending.set(token,{label,startMs:performance.now()});
      try { return await build.call(this,description); }
      finally { pending.delete(token); }
    };
  }
}
