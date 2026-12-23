const P='/src/photometric/';const {findScenario}=await import(P+'presets') as any;const {generateProceduralSplats}=await import(P+'procedural');
const {hiiScene}=await import(P+'volume/hii-gpu') as any;const s=generateProceduralSplats({...findScenario('milky_way')!.params});
const h=hiiScene([{ctx:s.structureCtx,kept:1}],0),q=(a:number[])=>{a.sort((x,y)=>x-y);return [.05,.25,.5,.75,.95].map(f=>+a[Math.floor(f*a.length)]!.toPrecision(3)).join(' / ')};
const row=(k:number,j:number)=>h.regions.map((_:any,i:number)=>h.rows[40*i+4*k+j]);
console.log('near share',h.near.toFixed(3),'mean reach',h.reach.toFixed(0));console.log('reach pc',q(row(8,3)));console.log('boost at 50 pc',q(row(9,2).map((x:number)=>x/2500)));console.log('boost at 200 pc',q(row(9,2).map((x:number)=>x/40000)));console.log('wall tau V',q(row(9,3)));console.log('starlight 1e6',q(row(3,3)),'line',q(h.regions.map((_:any,i:number)=>h.rows[40*i+14]*h.rows[40*i+1]*h.rows[40*i+2])));
