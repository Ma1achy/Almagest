export const diagnosticOptions = {
  file:'dump file', offset:'byte offset', count:'number of bytes', schema:'flag', describe:'flag', previous:'PNG file', fields:'comma-separated names',
  region:'line|plane|sphere|box[:x,y,z,radius] in field units', level:'non-negative integer',
  grid:'samples per axis, 2 to 512 (at most 262144 points)', n:'count from 1 to 10000',
  seeds:'first:last inclusive', 'fail-if':'summary condition, e.g. invalid>0',
  a:'live|local|URL', b:'live|local|URL', verb:'quoted command', attach:'flag',
};

export const diagnostics = [
  ['dump','chosen|queue|spaces|bodies|system','Read what the engine holds: the pieces chosen for a held frame, the queue of jobs, the spaces of the scene, or the bodies and record of the visited star','dump bodies --fields id,radius,mass','fields region level grid as out'],
  ['watch','','Read consecutive engine frames, optionally selecting named metrics','watch --n 10 --fields counts.bodies','n fields out'],
  ['record','','Save consecutive frames and their named metrics','record --n 60 --out frames.json','n fields out'],
  ['diff','first second','Compare recorded medians against measured variation','diff before.json after.json','out'],
  ['survey','KIND','Measure generated systems, worlds or cosmic web tile seams','survey worlds --n 500 --fail-if impossible>0','n seeds fail-if out'],
  ['sheet','files...','Put PNGs or saved answers and their keys on a printable page','sheet a.png b.png --out sheet.html','out'],
  ['doctor','[address]','Check the frame, camera and generated bodies. Start here.','doctor system:42','out'],
  ['mcp','','Serve JSON-RPC on standard input and output. Add --attach to accept a code from the engine menu.','mcp','attach'],
];

export function validateDiagnostics(name,args,flags,usage) {
  for (const [key,min,max] of [['grid',2,512],['n',1,10000],['level',0,30]]) {
    if (key in flags && (!/^\d+$/.test(flags[key]) || +flags[key]<min || +flags[key]>max))
      usage('Use --'+key+' from '+min+' to '+max);
  }
  if (name==='read' && (flags.file && args.length || !flags.file && (flags.offset || flags.count))) usage('Use read --file FILE [--offset BYTE --count BYTES]');
  if (flags.fields && (flags.fields.split(',').some(x=>['watch','record'].includes(name) ? !x.trim() : !/^[\w.-]+$/.test(x)) || new Set(flags.fields.split(',')).size!==flags.fields.split(',').length))
    usage('Use --fields with distinct names separated by commas');
  if (flags.seeds && !/^\d{1,15}:\d{1,15}$/.test(flags.seeds)) usage('Use --seeds FIRST:LAST inclusive');
  if (flags.region) {
    const [kind,coordinates,...extra] = flags.region.split(':');
    if (!['line','plane','sphere','box'].includes(kind) || extra.length || coordinates !== undefined &&
        (coordinates.split(',').length!==4 || coordinates.split(',').some(x=>!x.trim() || !Number.isFinite(+x)) || +coordinates.split(',')[3]<=0))
      usage('Use --region line, plane, sphere or box, optionally followed by :X,Y,Z,RADIUS');
    if (kind==='box' && +(flags.grid ?? 64)>64) usage('Use --grid at most 64 for a box');
  }
  if (name==='dump' && flags.as && !['json','csv','f32','png'].includes(flags.as)) usage('Use --as json, csv, f32 or png');
  if (name==='compare' && (flags.a || flags.b || flags.verb) && (!flags.a || !flags.b || args.length))
    usage('Use compare --a live --b local [--verb "doctor system:42"]');
  if (flags.previous && !flags.describe) usage('Use --previous with --describe');
  if (flags.page && flags.page !== true) {
    if (flags.session || flags.on === 'twin' || flags.march) usage('Use --page with --on soft, chip or screen when starting a page');
    flags.on ??= 'soft';
  }
}
