import { TelescopePass } from '../../src/engine/gpu/telescope';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import { telescopeKernels, type OpticalGrid } from '../../src/engine/camera/observe/psf';
import { read } from './read';

// Wide kernels reach past a quarter of the longest transform (256 pixels).
const side = 304;
const c = side/2;
/** Star centres in pixel indices: subpixel phases, then a star crossing the frame edge. */
export const phases:[number,number][] = [[c,c],[c+.25,c-.25],[c+.5,c+.5],[c+1.75,c+3.4],[c+5.1,c-6.6],
  [2.3,c],[.4,c+.25],[-.4,c],[-1.2,c+.6],[side-.6,side-1.3]];

function weight(offset:number) {
  const x = Math.abs(offset), t = Math.max(0,2-x);
  return (x<1 ? 4-x*x*(6-3*x) : t*t*t)/6;
}
// The raster's footprint: cubic B-spline weights on the pixels inside the frame.
function footprint([x,y]:[number,number]) {
  const taps:{x:number,y:number,w:number}[] = [];
  for (let j=Math.floor(y)-1; j<=Math.floor(y)+2; j++) for (let i=Math.floor(x)-1; i<=Math.floor(x)+2; i++) {
    const w = weight(i-x)*weight(j-y);
    if (w && i>=0 && j>=0 && i<side && j<side) taps.push({x:i,y:j,w});
  }
  return taps;
}

/** One star of unit flux through the wide path on the GPU, drawn once by the raster's
 * deposit and the pyramid, once by the exact-kernel gather. Both are compared with a
 * double-precision sum over the untrimmed kernel. Errors are fractions of the star's flux. */
export async function wide(survey:keyof typeof SURVEY_PRESETS) {
  const device = window.__galaxyRenderer!.device!;
  const pass = new TelescopePass(device,side,side);
  const { S, C, T } = { S:GPUBufferUsage.STORAGE, C:GPUBufferUsage.COPY_DST, T:GPUTextureUsage.TEXTURE_BINDING };
  const make = (data:Float32Array<ArrayBuffer>, usage=S) => {
    const b = device.createBuffer({size:data.byteLength,usage:usage|C});
    device.queue.writeBuffer(b,0,data);
    return b;
  };
  const camera = cameras[SURVEY_PRESETS[survey].camera];
  const grid:OpticalGrid = {camera,survey:SURVEY_PRESETS[survey]};
  pass.prepare(grid);
  const active = !!pass.activePyramid;
  const kernels = telescopeKernels(grid,side-1);
  const obs = new Float32Array(80);
  obs[28] = 1; // flux_cfg.x
  new Uint32Array(obs.buffer)[62] = 1; // counts_pad.z: physical display
  const state = new Float32Array(16);
  state[6] = 1e-6; // white level: every star is bright
  const dust = device.createTexture({size:[side/2,side/2],format:'rgba32float',usage:T}).createView();
  const args = { obsBuf:make(obs,GPUBufferUsage.UNIFORM), autoExpStateBuf:make(state),
    tileBoundsBuf:make(new Float32Array(new Uint32Array([0,0,0,2]).buffer)),
    projPrimsBuf:make(new Float32Array(20)), activeSlots:1,
    dvViews:[dust,dust,dust] as [GPUTextureView,GPUTextureView,GPUTextureView],
    layerViews:[dust,dust] as [GPUTextureView,GPUTextureView] };
  const rows = [];
  for (const at of phases) {
    const taps = footprint(at), inside = taps.reduce((s,t)=>s+t.w,0);
    const exact = kernels.slice(0,3).map(k=>{
      const out = new Float64Array(side*side), R = k.radius, n = 2*R+1;
      const value = (x:number,y:number)=>Math.abs(x)<=R && Math.abs(y)<=R ? k.flux[(y+R)*n+x+R]! : 0;
      for (const t of taps) {
        let mass = 0;
        for (let y=0; y<side; y++) for (let x=0; x<side; x++) mass += value(x-t.x,y-t.y);
        for (let y=0; y<side; y++) for (let x=0; x<side; x++) out[y*side+x]! += t.w/mass*value(x-t.x,y-t.y);
      }
      return out;
    });
    const plane = new Float32Array(side*side*4);
    for (const t of taps) plane.fill(t.w,4*(t.y*side+t.x),4*(t.y*side+t.x)+3);
    const draw = async (bright:boolean) => {
      device.queue.writeBuffer(pass.input,0,bright ? new Float32Array(plane.length) : plane);
      const enc = device.createCommandEncoder();
      if (bright) {
        const star = new Float32Array(20);
        star.set([at[0]+.5,at[1]+.5,0,8]);
        star.set([1,1,1],16);
        device.queue.writeBuffer(args.projPrimsBuf,0,star);
        pass.encodeExtractBrightStars(enc,args);
      }
      pass.encode(enc,undefined,undefined,undefined,true);
      const got = await read(device,enc,pass.result,side*side);
      return got.map((a,k)=>({
        max:a.reduce((m,v,i)=>Math.max(m,Math.abs(v-exact[k]![i]!)),0),
        flux:a.reduce((s,v)=>s+v,0)-inside,
        peak:Math.max(...a)/exact[k]!.reduce((m,v)=>Math.max(m,v),0)-1,
      }));
    };
    rows.push({at,inside,raster:await draw(false),gather:await draw(true)});
  }
  pass.destroy();
  return {survey,active,rows};
}
