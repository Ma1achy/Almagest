const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {hiiScene}=await import(P+'kinds/nebula/hii-gpu') as any;const s=generateProceduralSplats({...findScenario('milky_way')!.params});
const h=hiiScene([{ctx:s.structureCtx,kept:1}],0),q=(a:number[])=>{a.sort((x,y)=>x-y);return [.05,.25,.5,.75,.95].map(f=>+a[Math.floor(f*a.length)]!.toPrecision(3)).join(' / ')};
const row=(k:number,j:number)=>h.regions.map((_:any,i:number)=>h.rows[40*i+4*k+j]);
console.log('near share',h.near.toFixed(3),'mean reach',h.reach.toFixed(0));console.log('reach pc',q(row(8,3)));console.log('boost at 50 pc',q(row(9,2).map((x:number)=>x/2500)));console.log('boost at 200 pc',q(row(9,2).map((x:number)=>x/40000)));console.log('wall tau V',q(row(9,3)));console.log('starlight 1e6',q(row(3,3)),'line',q(h.regions.map((_:any,i:number)=>h.rows[40*i+14]*h.rows[40*i+1]*h.rows[40*i+2])));
const L=h.regions.reduce((a:number,r:any)=>a+r.stars+(r.c.around??0),0);console.log('starlight of regions 1e6',L.toFixed(0),'near',h.nearLight.toFixed(1),'of galaxy',s.structureCtx.params.intrinsicLum1e6LsunR);
{let a=0,b=0;const hd=1000;for(let i=0;i<h.regions.length;i++){const R=h.rows[40*i+35],A=h.rows[40*i+38],lit=.925*1.3*Math.min(2.6*h.regions[i].radius,1.2*h.regions[i].rMax),pcm=1;
 // photons of the layer there: near share * leaked, by construction = integral of A w / r^2 * density
 const q=h.regions[i].c.q;let f=0,g=0;for(let k=0;k<400;k++){const r=(k+.5)/400*R,w=(1-r*r/R/R)**2,x=A*w/(r*r+.25*lit*lit+1);f+=A*w;g+=x/(1+x/20)*r*r;}const near=1-Math.exp(-R/1000);const hc=1;a+=q*near;b+=q*near*g/f;}
console.log('leaked light near regions kept after softening and the cap',(b/a).toFixed(3));}
