import {readFileSync,writeFileSync} from 'node:fs';const {sunPose}=await import('/src/photometric/milky-way') as any;
const c=JSON.parse(readFileSync('/private/tmp/claude-501/s/631433806281/scratchpad/c.json','utf8'));c.sun=sunPose(0,0,40);
const S=process.env.LAB+'/tmp/bakeoff/nebulae/';const J:any[]=[];for(const k of ['sun','disc','6R'])for(const [v,r] of [['base','base'],['new','shoot/c']])J.push({id:k+'-'+v,preset:'milky_way',width:1512,height:945,dpr:1,settle:4000,time:30,survey:'hst_true_halpha',camera:c[k],root:S+r+'/photoreal'});
writeFileSync(S+'shots/time.json',JSON.stringify(J));
