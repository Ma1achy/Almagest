import { companionShare, makeSystem } from '../../universe/systems/make';
import { stars } from '../../universe/systems/record';
import { quantile } from '../../app/measure/frame/stats.dev';
import { bodyFaults, type Finding } from '../inspect/body-faults.dev';
import { measureColumn } from '../field/sample-grid.dev';
import { testCondition } from '../universe/conditions.dev';
import { surveyWeb } from './web.dev';
import { surveyWorlds } from './worlds.dev';
import { usage, type Request } from '../verbs.mjs';

export function surveySystems(request: Request) {
  const { args, flags } = request;
  if (args[0] === 'web') return surveyWeb(request);
  if (['world', 'worlds'].includes(args[0]!)) return surveyWorlds(request);
  if (!['system', 'systems'].includes(args[0]!)) usage('Survey of ' + args[0] + ' not in yet. Use survey system, survey worlds or survey web');
  const n=Number(flags.n ?? 200);
  const [first,last]=(flags.seeds ?? '1:'+n).split(':').map(Number) as [number,number];
  if (last-first+1<n) usage('Use --seeds with at least --n different seeds');
  const findings: Finding[]=[];
  let multiple=0,invalid=0;
  const rows=Array.from({length:n},(_,i)=>{
    const seed=first+Math.round(i*((last-first)/Math.max(n-1,1))),address='system:'+seed;
    // source: Engine.loadScene system:SEED, one solar mass at 4.6 Gyr and solar metallicity.
    const system=makeSystem({seed,mass:1,age:4.6,metals:0});
    const faults=bodyFaults(system.bodies);
    if (faults.length) invalid++;
    for (const f of faults) findings.push({...f,text:address+' '+f.text,next:'doctor '+address});
    const count=stars(system).length;
    if (count>1) multiple++;
    return {address,stars:count,bodies:system.bodies.length,planets:system.bodies.filter(b=>b.kind==='planet').length};
  });
  const values=rows.map(r=>r.bodies), q1=quantile(values,.25), q3=quantile(values,.75);
  // source: Tukey's 1.5 IQR fences. Binomial standard error for the generator's companion share.
  const fence=1.5*(q3-q1), expected=companionShare(1), error=Math.sqrt(expected*(1-expected)/n);
  const outliers=rows.filter(r=>r.bodies<q1-fence || r.bodies>q3+fence);
  const summary={n,invalid,outliers:outliers.length,multiple,share:multiple/n,expected,standardErrors:(multiple/n-expected)/error};
  if (Math.abs(summary.standardErrors)>3) findings.push({severity:'warning',text:'Multiplicity differs from the formation law by more than three standard errors.',value:summary.standardErrors,next:'dump bodies '+rows[0]!.address});
  const failed=flags['fail-if'] && testCondition(summary,flags['fail-if']);
  if (failed && failed.pass) findings.push({severity:'error',text:'Survey met the failure condition '+failed.condition+'.',value:Number(failed.actual),next:'survey'});
  return {summary,rows,findings,failed:!!failed && failed.pass,units:{share:'fraction',expected:'fraction',standardErrors:'σ'},
    law:'Initial stellar multiplicity at one solar mass, before survival cuts. Body counts outside Tukey fences are listed.',
    spread:measureColumn(values,n),outliers};
}
