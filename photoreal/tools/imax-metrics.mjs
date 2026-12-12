// Production FilmPass at 6 µm/sample. Read a 48 µm circular aperture
// every eight pixels at net D=1. Compare green (or silver) against
// the granularity curve, then measure a wedge and the rear return.
export async function measureImax({run,data,filmDevice,sample,w,h}) {
  const metrics={};
  for(const id of ['imax_500t_50','imax_250d_50','imax_50d_50','imax_doublex_50','cinestill']){
    const {stock,lens,body,mono}=filmDevice(id);
    const c=mono?1:2;
    const base=stock.hd[0][c];
    const logH=sample(stock.hd.map(r=>[r[c],r[0]]),base+1);
    const patch={id,crop:body.formatMm[1]*1000/h/6,seconds:1/48,fNumber:2.8};
    const q=Math.PI*lens.transmission/(4*2.8**2*48);
    data.fill(10**logH/q);
    const d=await run(patch,'density');
    const samples=[];
    for(let y=4;y<h;y+=8)for(let x=4;x<w;x+=8){
      let v=0,n=0;
      for(let j=-4;j<4;j++)for(let i=-4;i<4;i++){
        if((j+.5)**2+(i+.5)**2>16) continue;
        v+=d[4*((y+j)*w+x+i)+c-1];
        n++;
      }
      samples.push(v/n);
    }
    const mean=samples.reduce((s,x)=>s+x,0)/samples.length;
    const rms=1000*Math.sqrt(samples.reduce((s,x)=>s+(x-mean)**2,0)/samples.length);
    const expected=stock.grain?.length?1000*sample(stock.grain[c-1],base+1):stock.params.rms[c-1];
    const wedge=[];
    for(const x of [-2.5,-2,-1.5,-1,-.5]){
      data.fill(10**x/q);
      const d=await run(patch,'density');
      let sum=0;
      for(let i=0;i<w*h;i++) sum+=d[4*i+c-1];
      wedge.push(sum/(w*h)-sample(stock.hd,x,c));
    }
    data.fill(0);
    data.fill(1,4*(w*(h/2)+w/2),4*(w*(h/2)+w/2)+3);
    const ring=await run(patch,'density');
    let halo=0;
    for(let i=0;i<w*h;i++) halo+=ring[4*i+3];
    data.fill(1000);
    const auto={...patch,automatic:true,program:'Auto',metering:'spot',tracking:false};
    const meter=Array.from((await run(auto,'meter')).slice(0,4));
    data.fill(.001);
    const tracked=Array.from((await run({...auto,tracking:true},'meter')).slice(0,4));
    metrics[id]={net:mean-base,rms,expected,wedge,halo,meter,tracked};
  }
  return metrics;
}
