import { source as code } from '../../src/photometric/film/pass';
import { library, type Hardware } from '../../src/photometric/film/device';
import { measure } from './measure';
import { read, side } from './read';

// Local stamp on the lens image plane. Translate only the field origin,
// preserving the actual variation across the stamp. No stock scatter or chemistry.
export function filmBench() {
  const device = window.__galaxyRenderer!.device!;
  const source = code.replace('return (vec2f(p)+0.5-0.5*cfg[0].xy)*cfg[0].z;',
    'return (vec2f(p)-0.5*cfg[0].xy)*cfg[0].z+cfg[1023].xy;');
  if (source===code) throw Error('Film field origin changed');
  const module = device.createShaderModule({code:source});
  const pipeline = (entryPoint:string)=>device.createComputePipeline({layout:'auto',compute:{module,entryPoint}});
  const passes = ['project','veil_x','mass_x','lens_x','mass_y','lens_y','veil_y','mix_veil'].map(pipeline);
  const buffer = (size=16*side*side,usage=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC) =>
    device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST});
  const cfg = buffer(16384,GPUBufferUsage.UNIFORM), aperture=buffer(16);
  const radiance=buffer(), image=buffer(), rows=buffer(), scratch=buffer();
  const groups = [[radiance,image],[image,rows],[scratch,image],[image,scratch],[image,scratch],[scratch,image],[rows,scratch],[scratch,image]].map(([a,b],i)=>
    device.createBindGroup({layout:passes[i]!.getBindGroupLayout(0),
      entries:[cfg,a!,b!,aperture,...(i===0?[rows]:[])].map((buffer,binding)=>({binding,resource:{buffer}}))}));
  const lenses = library.filter(part=>part.kind==='optics') as Hardware[];
  return {ids:lenses.map(x=>x.id), async run(index:number,field:number) {
    const {id,params} = lenses[index]!;
    const lens = params!;
    const f = lens.fRange![0]!;
    const pitch = Math.hypot(.437*f*.55,lens.aberrationUm!)/3;
    const data = new Float32Array(4096);
    data.set([side,side,pitch,22000]);
    data[4]=1;
    data[6]=lens.focalMm!*1000;
    data[11]=1;
    data[12]=f;
    data[15]=lens.mechanicalEv!;
    data[58]=1; // per-pixel flux, including the solid angle
    data.set([...lens.focusShiftUm!,lens.lateralUm!,1e15,1e15,1e15,lens.aberrationUm!],24);
    data[467*4+3]=Number(!id.startsWith('imax') && lens.focalMm===50);
    data[1023*4]=field*data[3]!;
    device.queue.writeBuffer(cfg,0,data);
    device.queue.writeBuffer(aperture,0,Float32Array.of(f,0,0,0));
    const errors:Record<string,number[]> = {};
    const result = [];
    const c=side/2;
    for (const [name,points] of Object.entries({
      centre:[[c,c,1]],quarter:[[c,c,.75],[c+1,c,.25]],
      half:[[c,c,.5],[c,c+1,.5]],corner:[[0,0,1]],edge:[[0,c,1]],
      extended:Array.from({length:512},(_,i)=>[i%32,Math.floor(i/32),1/512]),
    })) {
      const input = new Float32Array(side*side*4);
      for (const [x,y,w] of points) input.set([w!,w!,w!,0],4*(side*y!+x!));
      // The input contains the solid-angle cos³. After conversion back
      // to radiance and cos⁴ projection, one cosine and clipping remain.
      let expected=0;
      for (const [x,y,w] of points) {
        const r2=((x!-c)*pitch+data[4092]!)**2+((y!-c)*pitch)**2;
        expected+=w!*2**(-lens.mechanicalEv!*r2/data[3]!**2)/Math.sqrt(1+r2/data[6]!**2);
      }
      device.queue.writeBuffer(radiance,0,input);
      const enc=device.createCommandEncoder();
      const pass=enc.beginComputePass();
      for (const [i,pipeline] of passes.entries()) {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,groups[i]!);
        pass.dispatchWorkgroups(side/8,side/8);
      }
      pass.end();
      const planes=await read(device,enc,image);
      errors[name]=planes.map(a=>a.reduce((s,v)=>s+v,0)/expected-1);
      if (name==='centre') for (const [k,um] of [.64,.55,.46].entries())
        result.push({id,camera:id,field:'lens'+field,um,pitch,disc:um*f/pitch,...measure(planes[k]!)});
    }
    return {rows:result,errors};
  }};
}
