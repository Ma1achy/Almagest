import { common, nearest, usage } from '../../src/ui/verbs.mjs';
import { verbs } from './words.mjs';

const columns = {
  help:'verbs, common options, exit codes, devices and defaults', open:'session and engine capabilities', close:'closed session',
  state:'scene, universe, seed, causes, where, clock, params, camera, obs, debug, frame, ground and counts',
  status:'active systems with counts, light picture progress, job queue depth, running and failed jobs, chip and worker bytes, and standing faults',
  where:'place, name, address, frame, cell, offset, unitPc, seconds, body and heightM',
  frame:'telemetry, ground, bricks, memory, performance, counts and errors', lod:'channel, available, cells, pages, added and dropped',
  doctor:'frame and checks of camera, bodies, orbits and ground', survey:'law, spread, outliers and rows of address, bodies, planets and stars',
  dump:'kind, shape, fields, rows (records or interleaved numbers), measures by field and geometry for grids',
  proof:'which checks hold, fail or need a picture, with evidence for each',
  bench:'fixed route, per-run costs, raw frames, comparison and JSON file',
  record:'Real window, screen presentation times, page clock and film check',watch:'frame costs, late frame details, causes, repeated transfers and observation time',
  stats:'median, deviation, worst, frame and simultaneous values by metric, or current engine statistics',
  diff:'metrics, median change, noise and changed flag',look:'view, colours, numbers, frame, image dimensions, description and marks when requested',
  sheet:'printable page and number of panels',near:'targets with distanceM',views:'name, label, colours, numbers and availability',
  check:'condition, actual and pass',buffer:'buffer descriptions or first, rows, as and nonFinite',texture:'textures or channels, format, dimensions and nonFinite',
  gen:'generation inputs, trace, differences or map numbers',physics:'frame, body, orbit, sweep or ray measurements',
  find:'Addresses, distances, dates, matching facts, flight commands and search coverage', shots:'Named picture records or twin address and eye checks',
  hunt:'Ranked addresses with measurements and search progress',pixel:'Eye-ordered fragments, RGB contributions, screen values and residual, or projected candidates on the twin',compare:'changes by path or image differences',
};
const number = {type:'number'}, string={type:'string'}, object={type:'object'};
const list = items => ({type:'array',items});
const structure = properties => ({type:'object',properties,required:Object.keys(properties)});
const found = structure({severity:{enum:['error','warning','info']},text:string,value:{type:['number','string']},next:string});
const finding = {...found,properties:{...found.properties,address:string,limit:number}};
const count={type:'integer',minimum:0};
const numeric={type:['number','null','string'],description:'Non-finite numbers are NaN, Infinity or -Infinity as strings.'};
const shape=list(count);
const artifact=structure({file:string,format:string,bytes:count,shape,read:string});
const frame={telemetry:{type:['object','null']},queue:object,ground:object,bricks:object,memory:object,performance:object,counts:object,errors:list(string)};
const measures={...object,additionalProperties:{type:'object',properties:{
  count,empty:count,nonFinite:count,clipped:count,ceiling:number,least:numeric,most:numeric,mean:numeric,spread:numeric,
  leastPoint:list(number),mostPoint:list(number),jumpPoint:list(number),jump:number,repeats:count,mirrored:count,pairs:count,seam:count,
  spectrum:{description:'One-sided power in squared field units by row wavelength. Row mean removed, zero padded, repeated longitude endpoint excluded. Rows with non-finite samples are omitted.',
    ...structure({rows:count,omitted:count,samplesPerRow:count,transformSize:count,
      bands:list(structure({longestSamples:number,shortestSamples:number,power:number}))})},
  byScale:list(structure({lag:count,meanSquare:number})),
}}};
const metrics={kind:{const:'metrics'},source:string,rows:list(structure({index:count,values:{...object,additionalProperties:numeric}}))};
const dataFields={
  open:{session:string,idleSeconds:number,pid:count,opened:{type:'boolean'}},close:{closed:{type:['boolean','string']}},
  help:{verbs:list(object),common:object,exitCodes:object,devices:object,defaults:string},
  proof:{rows:list(object),lines:list(string),names:list(string),catalogueSeed:count},
  bench:{route:string,version:string,runs:count,widthPx:count,heightPx:count,device:string,build:string,lines:list(string),rows:list(object),real:list(object)},
  frame,status:{systems:object,systemCount:count,totalChosen:count,light:object,jobs:object,bytes:object,faults:list(string),late:count,coming:count,leftOut:count,frame:count},doctor:{frame:{...object,properties:frame},field:object,address:string,checks:list(object),lines:list(string)},record:{files:object,agrees:{type:'boolean'},frames:count,seconds:number},watch:{...metrics,lines:list(string),overhead:object,causes:list(object),overMs:number},
  dump:{kind:string,fields:list(string),rows:list({anyOf:[list(numeric),object]}),shape,measures,source:string,
    region:{enum:['line','plane','sphere','box']},radius:number,centre:list(number),coordinateUnit:string,order:string,
    edge:object,image:artifact,numbers:artifact},
  survey:{law:string,spread:object,failed:{type:'boolean'},rows:list(structure({address:string,stars:count,planets:count,bodies:count})),outliers:list(object)},
  diff:{rows:list({...object,properties:{key:string,changed:{type:'boolean'},before:numeric,after:numeric,delta:number,noise:number,missing:string}})},
  stats:{metrics:{...object,additionalProperties:{...object,properties:{n:count,median:numeric,deviation:numeric,worst:numeric,frame:count,also:object,nonFinite:count}}}},
  look:{view:string,out:string,colours:string,width:count,height:count,numbers:object,frame:object,marks:list(object),
    description:{...object,properties:{columns:count,rows:count,cells:list(object),coverage:list(object),marks:list(object),method:string}}},
  sheet:{out:string},read:{file:string,offset:count,bytes:count,base64:string,next:{type:['integer','null']}},
  check:{condition:string,actual:{},pass:{type:'boolean'}},lod:{channel:string,available:{type:'boolean'},count,cells:list(object),pages:object},
  hunt:{checked:count,seedsDone:count,found:count,matches:list(object)},pixel:{x:count,y:count,parts:list(object),screenRgb8:list(count),differenceRgb8:list(number),candidates:list(object)},
};
export function schema(name) {
  const verb=verbs.find(v=>v.name===name);
  if (!verb) usage('Run help --json to find a verb');
  const fields = structure({
    ok:{type:'boolean'},what:{const:name},at:structure({address:{type:['string','null']},frame:{type:['string','null']},
      moment:{type:['number','null'],description:'seconds'},build:string,settings:object}),
    units:{...object,additionalProperties:string},summary:{...object,additionalProperties:number},
    data:{description:columns[name] ?? verb.help,properties:{...dataFields[name],artifact,omitted:count,preview:string,omittedCharacters:count}},
    findings:list(finding),
    pictures:list(structure({file:string,legend:string})),next:list(string),
  });
  return {...fields,title:name, input:verb,sidecar:{file:'file or MCP read handle',bytes:'bytes',shape:'outer to inner dimensions',
    read:'read file with offset and count in bytes. Decode base64 and continue at next byte offset. Null means end of file.',omitted:'rows not shown in preview'}};
}

export function help(command) {
  const list=command ? verbs.filter(v=>v.name===command) : verbs;
  if (!list.length) usage('Try help '+nearest(command,verbs.map(v=>v.name)));
  return {verbs:list,common,exitCodes:{0:'success',1:'execution failed',2:'usage',3:'session ended',4:'condition failed',86:'graphics stopped'},
    devices:{twin:'No graphics. Scene data, geometry and WGSL interpreter.',soft:'SwiftShader. The whole page, drawn by the processor. A picture is taken after one ray in every pixel. Use --rays N for finer light. The first preview can lack diffuse light and dust (volumePending). Default split tiles, --march whole for the undivided ray.',
      chip:'Guarded device. Requires GPU_STOP_FILE, GALAXY_GPU_LOCK and GPU_LANE.'},
    defaults:'Start with doctor. Use VERB --schema for the answer form. Twin for numbers, soft for pictures. Use --session NAME after open. --soft means --on soft.',
    dump:verbs.find(v=>v.name==='dump').help,
    agent:'mcp --attach listens on 127.0.0.1 for the code shown by Let an agent in. For a local visitor give --page the exact loopback URL. Chrome may ask for local network access. Safari may block the connection. If blocked, use --page live or local in a new visit.'};
}
