import { it } from 'vitest';
import { globe, REACH, LAKE, A, readAt } from '../../../src/photometric/body/living/globe';
import { WORLDS } from '../../../src/photometric/body/living/record';
it('x', () => { for (const k of ['wet','thick'] as const) { const g = globe(WORLDS[k], 6e6);
  const flows = [...Array(g.rivers.length/REACH).keys()].map(i => g.rivers[i*REACH+8]!).sort((a,b)=>b-a);
  const rows = [-80,-60,-45,-30,-15,0,15,30,45,60,80].map(l => { let T=0,R=0,c=0,q=0,e=0; for (let k=0;k<64;k++){ const a=k/64*2*Math.PI,s=l*Math.PI/180; const d=[Math.cos(s)*Math.cos(a),Math.cos(s)*Math.sin(a),Math.sin(s)] as any; T+=readAt(g.warmth,A,d)/64;R+=readAt(g.rain,A,d)/64;c+=readAt(g.heaps,A,d)/64;q+=readAt(g.decks,A,d)/64;e+=readAt(g.high,A,d)/64;} return [l,T-273,R,c,q,e].map(x=>+x.toFixed(2)); });
  console.log(k, g.ms|0, 'shore', g.shore, 'reaches', flows.length, 'top', flows.slice(0,4), 'lakes', g.lakes.length/LAKE, 'list', g.list.length); console.table(rows); } });
