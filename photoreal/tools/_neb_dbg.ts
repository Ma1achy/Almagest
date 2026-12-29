const f=await import('/src/photometric/physics/nebular/front.ts');const h=await import('/src/photometric/volume/hii-map.ts');
const st=(a:Float32Array)=>[Math.min(...a),a.reduce((s,x)=>s+x,0)/a.length,Math.max(...a)].map(x=>+x.toPrecision(3));
const w = Array.from({ length: 40 }, (_, i) => { const d = f.octDecode((i * 0.618) % 1, (i * 0.755) % 1), k = 1.2 * 1.09 ** i; return { k: d.map((x:number) => x * k), p: i * 2.4, a: k ** -0.8 }; });
const norm = Math.sqrt(w.reduce((s, x) => s + x.a ** 2 / 2, 0));
const lumpy=(n0:number,sigma:number)=>(d:any, r:number) => n0 * Math.exp(sigma * w.reduce((s, x) => s + x.a * Math.sin(r * (d[0] * x.k[0]! + d[1] * x.k[1]! + d[2] * x.k[2]!) + x.p), 0) / norm - sigma * sigma / 2);
const T=(name:string,m:any,px:number,rays=80)=>{const map=h.packFrontMap(m);const g={map};
 const axis=[0.36,0.48,0.8],u=[0.8,-0.6,0],v=[0.48,0.64,-0.6],H=1.4*map.maxR;let sum=0,kn=0,hit=0;
 for(let j=0;j<rays;j++)for(let i=0;i<rays;i++){const x=(2*(i+.5)/rays-1)*H,y=(2*(j+.5)/rays-1)*H;const o=[0,1,2].map(c=>u[c]!*x+v[c]!*y-axis[c]!*3*H);
  const r=h.walkHii(g,o,axis,0,1e9,()=>px,acc,0,fr);for(const p of r.pieces)sum+=p.glow;if(r.knots){kn+=r.knots;hit++}}
 const sh=m.absorbed.reduce((s:number,a:number,i:number)=>s+a*m.solid[i],0);
 console.log(name,'px',px,'acc',acc,'fr',fr,'light/used',(sum*(2*H/rays)**2/(sh*m.qH)).toFixed(4),'kn',(kn/hit).toFixed(1),'share',sh.toFixed(3));};
let acc=1,fr=.6;
const U=f.buildFrontMap({q:1e49,ageMyr:.5,rMax:25},()=>500,32,100);console.log('U',st(U.R),st(U.K),st(U.w));
for(const px of [.02,.5])T('uniform',U,px);
const m=f.buildFrontMap({q:1e49,ageMyr:.5,rMax:25},lumpy(1500,1.4),64,64);
for(const k of ['R','K','w','absorbed','swept','wall','closed'])console.log(k,st(m[k]));
for(acc of [2,1,.5,.25])T('lumpy',m,.02);
acc=.5;for(const px of [.3,1,3])T('lumpy',m,px);
const b=f.buildFrontMap({ q: 1e48, ageMyr: 0.1, rMax: 8 }, (d:any, r:number) => 2e5 * Math.exp(-9 * d[2] * d[2]) / (1 + r * r), 64, 96);
for(const k of ['R','K','w','absorbed','closed'])console.log(k,st(b[k]));
for(acc of [1,.5,.25])T('two',b,.02,160);

for(fr of [.4,.2,.1])for(acc of [1,.25]){T('two',b,.02,160);T('lumpy',m,.02,120);}
fr=.05;acc=.1;T('two',b,.02,300);T('lumpy',m,.02,160)