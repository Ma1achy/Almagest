// How many tree nodes a stored sum of all regions needs, by view: voxel = the finer of R/f and never under one pixel.
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {hiiScene}=await import(P+'kinds/nebula/hii-gpu') as any,{VT_HII_ROWS}=await import(P+'engine/volume/layout') as any,La=await import(P+'universe/lattice') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx!,s=hiiScene([{ctx:c,kept:1}],0),pc=1000*c.gas!.kpcPerUnit;
const L=s.regions.map((r:any,i:number)=>{const o=4*VT_HII_ROWS*i;return {c:r.c.centre.map((v:number)=>v*pc),q:s.rows[o+1],R:s.rows[o]};});
let best=0,crowd=L[0].c;for(const a of L){let n=0;for(const b of L)if(Math.hypot(...a.c.map((x:number,i:number)=>x-b.c[i]))<2*b.R)n++;if(n>best){best=n;crowd=a.c;}}
const big=L.reduce((a:any,b:any)=>b.q>a.q?b:a);
console.log(L.length,'regions; voxel (pc) by level',[4,6,8,10,12].map(l=>l+': '+(La.vtVoxel(l)*pc).toPrecision(3)).join(', '));
const look=(name:string,eye:number[])=>{const to=name.startsWith('a region')?big.c:name.startsWith('150')?crowd:name.startsWith('inside')?[0,0,0]:[0,0,0],d=to.map((x:number,i:number)=>x-eye[i]),n=Math.hypot(...d);return d.map((x:number)=>x/n);};const px=2*Math.tan(25*Math.PI/180)/1890;
for(const [name,eye] of [['Sun',[-8180,0,20]],['in the disc',[-5000,3000,0]],['a region filling the frame',[big.c[0]-3*big.R,big.c[1],big.c[2]]],['150 pc from the crowd',[crowd[0]-150,crowd[1],crowd[2]]],['inside the crowd',crowd],['galaxy from outside',[0,-20000,20000]]] as any)
 for(const [f,pp] of [[12,3],[24,3],[48,3],[24,1]] as any){const keys=new Map<string,number>();let used=0,list=0;
  for(const r of L){const D=Math.max(0,Math.hypot(...r.c.map((x:number,i:number)=>x-eye[i]))-1.5*r.R),p=D*px;if(r.R<3*p)continue;{const g=look(name,eye),o=r.c.map((x:number,i:number)=>x-eye[i]),n=Math.hypot(...o),a=Math.acos(Math.max(-1,Math.min(1,o.reduce((s:number,x:number,i:number)=>s+x*g[i],0)/Math.max(n,1e-9))));if(n>1.5*r.R&&a-Math.asin(Math.min(1,1.5*r.R/n))>.75)continue;}list++;
   const v=Math.max(r.R/f,pp*p);let l=0;while(La.vtVoxel(l)*pc>v&&l<20)l++;const e=La.vtCellSize(l)*pc,h=1.5*r.R;
   const lo=r.c.map((x:number)=>Math.floor((x-h)/e)),hi=r.c.map((x:number)=>Math.floor((x+h)/e));
   for(let i=lo[0];i<=hi[0];i++)for(let j=lo[1];j<=hi[1];j++)for(let k=lo[2];k<=hi[2];k++){const n=[i,j,k].map((q,a)=>Math.max(0,Math.max(q*e-r.c[a],r.c[a]-(q+1)*e)));if(Math.hypot(...n)>h)continue;const key=l+':'+i+':'+j+':'+k;keys.set(key,(keys.get(key)??0)+1);used++;}}
  const N=keys.size,m=[...keys.values()].reduce((a,b)=>Math.max(a,b),0);console.log(name.padEnd(28),'R/'+f,pp+' px','regions over 6 px',list,'bricks',N,'MB at 16 B',(N*5832*16/1e6).toFixed(0),'region x brick',used,'most in one',m,'| cell-regions to make all',(used*5832/1e6).toFixed(0)+'M');}
