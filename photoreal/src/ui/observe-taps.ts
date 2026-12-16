import type { Tap } from '../graph/observe';
import type { RendererSession } from '../session/renderer-session';
import { filmCamera } from '../photometric/film/camera';
import { filmDevice } from '../photometric/film/device';

const nextFrame=()=>new Promise<number>(resolve=>requestAnimationFrame(resolve));

// One batch per edit. Serialise across dialog lifetimes because a linear
// readback temporarily owns the viewer's render targets.
let pending=Promise.resolve();
export function previews(session:RendererSession, taps:Set<Tap>, live:()=>boolean,
                         publish:(tap:Tap,url:string)=>void, failed:()=>void, retries=1) {
  pending=pending.then(async()=>{
    const {camera,obs}=session;
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d')!;
    const height=144, width=Math.max(64,Math.min(320,Math.round(height*camera.width/camera.height)));
    canvas.width=width;
    canvas.height=height;
    const display=document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    // WebGPU releases the drawable at presentation. Copy in the same frame.
    const deadline=performance.now()+30000;
    while (live()) {
      if (performance.now()>deadline) return failed();
      const now=await nextFrame();
      if (!live()) return;
      if (session.scriptedRafActive || !session.renderer.ready) continue;
      session.scriptedRafActive=true;
      try {
        await session.renderer.waitForGpuIdle();
        if (!live()) return;
        session.markDirty();
        if (!session.frame(now)) continue;
        ctx.drawImage(display,0,0,width,height);
        publish('display',canvas.toDataURL());
        break;
      } finally {
        session.scriptedRafActive=false;
      }
    }
    if (session.backend!=='webgpu' || session.scriptedRafActive) return failed();
    const img=ctx.createImageData(width,height);
    for (const tap of taps) {
      if (!live()) return;
      if (tap==='display') continue;
      if (tap==='density') {
        const stock=obs.filmDevice;
        if (!stock || stock==='telescope') return;
        const print=filmDevice(stock).reflection;
        const film=await session.renderer.readFilmTap();
        for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
          const src=Math.floor(y*film.height/height)*film.stride+Math.floor(x*film.width/width);
          for (let c=0;c<3;c++) {
            const d=film.data[4*src+c]!;
            img.data[4*(y*width+x)+c]=255*Math.sqrt(print?d:10**-d);
          }
        }
      } else {
        // The interactive film path fits a physical gate at draw time.
        // Use that same field of view for its unrecorded linear taps.
        const film=obs.filmDevice;
        const view={...camera,width,height};
        const framing=film && film!=='telescope' ? filmCamera(view,film,obs.filmCrop,obs.filmPresentation) : view;
        if (session.scriptedRafActive) return failed();
        session.scriptedRafActive=true;
        let planar:Float32Array;
        try {
          planar=await session.renderer.renderSceneLinearReadback(session.params,framing,{...obs},tap);
        } finally {
          session.scriptedRafActive=false;
          session.markDirty();
        }
        let peak=0;
        for (const v of planar) peak=Math.max(peak,v);
        const scale=5000/(peak||1);
        for (let i=0;i<width*height;i++) for (let c=0;c<3;c++) {
          img.data[i*4+c]=30*Math.asinh(Math.max(0,planar[i+c*width*height]!)*scale);
        }
      }
      for (let i=3;i<img.data.length;i+=4) img.data[i]=255;
      ctx.putImageData(img,0,0);
      if (live()) publish(tap,canvas.toDataURL());
    }
  }).catch(error=>{
    if (!live()) return;
    // A tier change replaces the GPU device during readback. Requeue
    // only the current edit, letting the readiness loop await recovery.
    if (error?.name==='AbortError' && retries>0) {
      previews(session,taps,live,publish,failed,retries-1);
      return;
    }
    console.warn('Observe preview',error);
    failed();
  });
}
