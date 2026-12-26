// Fast picture-tool field against the CPU twin, fine reads and coarse reads that share the fine read's shift.
import { fastField, lagOut } from '../../src/makers/galaxy/physics/dust/fast-field';import { gamerSum, gamerPhi, GAMER_DEFAULTS as G } from '../../src/makers/galaxy/physics/dust/gamer';import { logSpiralShear } from '../../src/makers/galaxy/physics/dust/field';
const p: any={topPeriod:1.1,ratio:2,shear:1,core:.2,vertical:1.3,phase:[.1,.2,.3],drive:[0,0],depth:0},f=fastField({...p,plane:()=>0,turn:undefined} as any),sh=logSpiralShear(p);let e1=0,e2=0,n=0,mean=0;
for(let i=0;i<3000;i++){const r=(k:number)=>(Math.sin(i*12.9898+k*78.233)*43758.5453%1+1)%1,x=[8*r(1)-4,8*r(2)-4,r(3)-.5] as [number,number,number],fp=1e-3*10**(2*r(4)),wide=5*fp;
const a=f.pair(...x,fp,wide),b=gamerPhi(gamerSum(p,G,x,fp,sh),G),c=gamerPhi(gamerSum(p,G,x,wide,sh,fp),G);e1+=(Math.log(a/b))**2;e2+=(Math.log(lagOut.wide/c))**2;n++;mean+=b;}
console.log('rms ln difference fine',Math.sqrt(e1/n).toFixed(4),'coarse',Math.sqrt(e2/n).toFixed(4),'mean',(mean/n).toFixed(3));
