// vite-node tools/film/transport-audit.ts > audit.json
// Keep plate-tagged paths and overflow separate for fixed-gain comparisons.
import {filmDevice} from '../../src/photometric/film/device';
import {filmParameters} from '../../src/photometric/film/parameters';
import {bands,gate,negative800,transport,vision} from '../../src/photometric/film/halation-mc';

const {stock}=filmDevice('cinestill');
const cfg=filmParameters({id:'cinestill',cdPerUnit:100,skyCd:0,seconds:.01,fNumber:2,
  automatic:false,tracking:true,crop:24e3/256/12,frame:714},256,256);
const fNumber=Number(process.env.MC_FNUMBER || 2);
const photons=Number(process.env.MC_SAMPLES || 30000);
const fit={...negative800,...JSON.parse(process.env.MC_FIT || '{}')};
const paths=bands.map(nm=>{
  const {layers,overflow,residual}=transport(stock,nm,fNumber,photons,fit,0,gate,true);
  if (residual>=.001) throw Error('Unresolved energy at '+nm);
  return {nm,overflow,residual,rows:layers.map(l=>[l.direct,l.returned,l.plate].map(rows=>rows.map(r=>Array.from(r))))};
});
console.log(JSON.stringify({cfg:Array.from(cfg),vision,fit,paths,photons,fNumber}));
