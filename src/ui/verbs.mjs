import { diagnostics, diagnosticOptions, validateDiagnostics } from './diagnostic-options.mjs';
import { plugs } from '../session/plug/for-tools.mjs';
const all = ['twin', 'soft', 'chip', 'screen'], picture = ['soft', 'chip', 'screen'], byHand = ['soft', 'chip', 'screen'];
const cards = plugs.flatMap(p => p.verbs ?? []), ofSystem = new Set(cards.map(v => v.name));
const each = part => Object.assign({}, ...cards.map(part));
const fields = {
  ...each(v => v.flags),
  ...diagnosticOptions, on: 'twin|soft|chip|screen', session: 'session name', soft: 'flag', json: 'flag', idle: 'seconds',
  march: 'split|whole on software startup', size: 'widthxheight px', view: 'view name', out: 'file', page: 'URL, live or local. Alone on look or film, include the interface', band: 'band id or three comma-separated ids',
  within: 'seconds', why: 'flag', arrive: 'flag', as: 'WGSL struct or scalar', rows: 'first:end (exclusive)',
  before: 'pass label', after: 'pass label', with: 'input JSON file', seconds: 'seconds', at: 'seconds',
  bare: 'flag', seed: 'universe seed', change: 'name=value[,name=value] to make again with', kind: 'kind or body id', distance: 'metres', height: 'metres', strip: 'flag', settled: 'flag', scene: 'place or address',
  place: 'causes of a place: warmth=K,pull=m/s2,air=Pa,light=W/m2,tech=craft, and life or peoples to allow what is imagined',
  here: 'flag', medium: 'air, water or gas by name', stuff: 'slot=material[,slot=material]', wet: 'share of pores filled, 0 to 1', pull: 'gravity of the place, m/s2', number: 'which of many, a whole number', many: 'how many together',
};
const capture = 'size march view out page band within settled', read = 'before after within';
const entries = [
  ['help', '[command]', 'Describe commands and their inputs', 'help --json'],
  ['goto', 'NAME or ADDRESS', 'Go to a scene, body, place or address', 'goto spiral', 'within'],
  ['tp', 'X [Y Z]', 'Move in scene units or system metres', 'tp 1 2 3'],
  ['time', '[set s|step s|run|pause|date]', 'Read or set the clock in seconds or UTC', 'time step 1', 'within'],
  ['speed', '[speed]', 'Set flight speed from 0.001 to 50', 'speed 2'],
  ['seed', '[integer|random]', 'Show or set the galaxy seed', 'seed 17'],
  ['view', '[name] [ids] [layout]', 'Choose a shader, mode, viewpoint or fields', 'view field planet.height', 'within'],
  ['debug', '[on|off]', 'Toggle debug logging and numbers', 'debug on'],
  ['fps', '', 'Show frame rate and frame time', 'fps'],
  ['stats', '[recording]', 'Show engine statistics or analyse a recording', 'stats','out'],
  ['copy', '', 'Copy console history to clipboard', 'copy', '', picture],
  ['export', '', 'Export console history as text', 'export', 'out', picture],
  ['clear', '', 'Clear console history', 'clear'],
  ['bench', '[suite|list]', 'Run or list benchmark suites', 'bench list', '', picture],
  ['open', '', 'Start a private session. It ends after 120 s without a question, or --idle seconds, at most 600', 'open --on twin', 'idle size scene view march seed change'],
  ['close', '[session]', 'Close a named session', 'close --session NAME'],
  ['state', '', 'Read pose, settings, location and frame', 'state', 'out'],
  ['where', '', 'Read location and address', 'where'],
  ['go', 'place|address|latitude longitude [height]|galaxy [X Y]', 'Visit a place or land. On the bare page, go galaxy leaves a star, or flies to the galaxy at X Y pixels or to the widest in the picture. --arrive answers on arrival, before all detail is there', 'go two-suns', 'height within arrive'],
  ['turn', 'dx [dy]', 'Drag the view in pixels', 'turn 20 -10', 'within'],
  ['lens', 'factor', 'Zoom by a positive ratio', 'lens 1.2', 'within'],
  ['orbit', '[body]', 'Orbit here or travel to a body', 'orbit', 'within'],
  ['walk', '', 'Walk on the ground here', 'walk', 'within'],
  ['set', 'field value', 'Write a setting in its listed units', 'set params.seed 27'],
  ['read', '[field]', 'Read a state path, list settings, or read part of a dump as base64', 'read camera.width','file offset count'],
  ['frame', '', 'Read counts, timings, outstanding work and errors', 'frame', 'out'],
  ['lod', '[dust|gas|ionised|stars|ground]', 'Read resident cells, levels and changes', 'lod ground', 'out'],
  ['views', '', 'List debug colours, numbers and availability', 'views'],
  ['check', 'field[operator value]', 'Require a true field or compare using = != > >= < <=', 'check ground.settled --within 30', 'within'],
  ['look', '[place or address]', 'Save a PNG of the engine or the page', 'look two-suns --size 128x96 --view patches --out a.png', capture + ' describe previous', picture],
  ['film', 'path.json', 'Draw a JSON array of command strings or arrays of commands, one frame per entry', 'film path.json --strip --out strip.png', capture + ' strip', picture],
  ['compare', 'first second', 'Compare JSON answers, profiles or two PNG files', 'compare a.png b.png --out diff.png', 'out a b verb'],
  ['buffer', 'list|read name', 'List buffers or decode rows by WGSL type or table prefix', 'buffer read "tile counts" --as u32 --rows 0:4', read + ' as rows out', picture],
  ['texture', 'list|read name', 'Read layer zero as PNG or interleaved .f32', 'texture read "layer distance" --out depth.f32', read + ' out', picture],
  ['shader', 'list|text kernel|run kernel', 'Inspect shaders or dispatch {entry,groups,bindings:{"0":{"0":{type:"f32",data:[1]}}}}', 'shader list', 'with out'],
  ['pixel', 'x y', 'Inspect one camera pixel, origin at top left', 'pixel 30 40 --why', 'why'],
  ['gen', 'explain [address]|trace|diff seed seed|diff a.json b.json|map [name]|things|steps address [n]|again address|part a b|twice address|why ground [species]', 'Inspect generation step by step, change and make again, jobs, world maps or compare seeds or saved builds', 'gen explain system:42', 'out size within change'],
  ['happenings', '[now|span|next|last|kinds] [hour|day|year|seconds|kind]', 'What happens on this world or star, and when: eclipses, tides, quakes, eruptions, falls, novae, the lives of its stars and worlds, and galaxies that join', 'happenings next eclipse', 'here'],
  ['sound', 'list|explain NAME|hear NAME|far CROWD|vary NAME|blend NAME NAME|room|ears NAME|live NAME|now|quiet', 'What things sound like, by their causes and materials: numbers, loudness by band and a WAV file; ears, live: two ears in the room', 'sound hear footstep --stuff ground=snow --change weightKg=80', 'at seconds change medium pull stuff wet number many'],
  ['way', 'bases|why BODY LAT LON|find BODY LAT LON LAT LON|at BODY LAT LON LAT LON|ship WORLD WORLD|lanes [WORLD...]', 'Find a way over the visited world for a body or a mover recipe, read where it is at a time, or fly between worlds', 'way bases', 'at kind height'],
  ['physics', '[orbits|ground|light [x y]|ray [x y]|frames|shapes|sweep dx dy dz|motion body]', 'Inspect orbits, frames and a body\'s motion at a clock time, light at a pixel or a sweep in ground metres', 'physics orbits --at 3600', 'at out'],
  ['particles', '[inspect design [number]|levels design [metres]]', 'Where one particle of a design is and why, or how its groups and sums stand at a distance, on a test ground', 'particles inspect snow 81234 --at 14', 'at'],
  ['page', '', 'Read interface, focus, held keys, log and storage', 'page', '', picture],
  ['proof', '', 'Open the engine proof tour', 'proof', '', picture],
  ['see', '[word]', 'The whole page as one picture, and each thing on it that can be pressed or read. Open with --page bare or app', 'see --page bare --out page.png', 'out within size', byHand],
  ['hand', 'action [what...]', 'Act by real input at a place x,y or on a thing by name or @ref: move press hold double drag wheel keys text choose tap swipe pinch pad size wait', 'hand press Fill', 'within size', byHand],
  ['faults', '[wide|upright]', 'Walk the controls and list faults of the interface', 'faults --within 900', 'out within n size', ['soft']],
  ...diagnostics,
  ['stop', '', 'Hold the frame and take it apart; --within seconds waits first for what is late', 'stop', 'within'],
  ['step', '[frame|pass] [name]', 'Make one frame, or go to the next pass of the held frame or a named one', 'step pass'],
  ['run', '', 'Let frames run again', 'run'],
  ['stamp', '', 'The clock and the number of every picture shown, from a page opened with ?stamp=1', 'stamp'],
  ['passes', '', 'List the passes of the held frame with what each reads and writes', 'passes'],
  ['records', 'list|show|fits|vary|lend|blend|draw|sheet [design] [more...]', 'List designs, or vary, lend to, blend and draw them: vary ID [seed] [0 to 1], lend ID part FROM [its part], blend ID ID [share] [seed], draw KIND [seed], sheet ID [seed] [0 to 1]', 'records vary building:alpine-loft 7 0.6', 'place'],
  ['hunt', '[arguments]', 'Reserved for the vanishing hunter', 'hunt', '', []],
  ['plugs', '[id]', 'List the systems on the plug: what each has, its settings, what it reads and what is not in yet', 'plugs'],
  ...cards.map(v => [v.name, v.words ?? '', v.help, v.photographExample ?? v.example, [...v.options ?? [], ...Object.keys(v.flags ?? {})].join(' ')]),
];
const subcommands = {
  gen: { map:picture, trace:picture }, shader: { run:['twin','soft'] }, profile: { cpu:picture, frame:picture, load:picture, hot:picture },
};
const parameters = {
  dump:'kind address?', survey:'kind', diff:'first:file second:file', sheet:'files:file',
  goto: 'destination', go: 'destination|latitude:number:deg longitude?:number:deg height?:number:m',
  tp: 'X:number:m-or-scene Y?:number:m-or-scene Z?:number:m-or-scene', time: 'action? seconds?:number:s',
  speed: 'speed?:number:ratio', seed: 'seed?:integer|random', turn: 'dx:number:px dy?:number:px',
  lens: 'factor:number:ratio', pixel:'x:integer:px y:integer:px', set: 'field value:setting:see-read',
  check:'condition', compare:'first:file second:file', film:'path:file',
  buffer:'action name?', texture:'action name?', shader:'action kernel?',
  gen:'action address|map|seed?:string|integer otherSeed?:integer', physics:'action? x?:number:px-or-m y?:number:px-or-m z?:number:m',
  records:'action design? more?', look:'destination?', lod:'channel?', view:'name?', debug:'enabled?:boolean',
  particles:'action? design? number?:number:count-or-m',
  ...each(v => v.inputs && { [v.name]: v.inputs }),
};
function argumentsOf(name,words) {
  if (!words) return [];
  return (parameters[name] ?? words.replace(/^\[(.*)\]$/,'$1?')).split(' ').map(spec=>{
    const [key,type='string',unit] = spec.split(':');
    return {word:key.replace(/\?$/,''), type, unit, optional:key.endsWith('?')};
  });
}
const actions = {
  buffer: { list:[0,0], read:[1] }, texture: { list:[0,0], read:[1] },
  shader: { list:[0,0], text:[1], run:[1] },
  gen: { explain:[0], trace:[0,0], map:[0], diff:[2,2], things:[0,0], steps:[1,2], again:[1,1], part:[2,2], twice:[1,2], why:[1] },
  records: { list:[0,1], show:[1,1], fits:[1,1], vary:[1,3], lend:[3,4], blend:[2,4], draw:[1,2], sheet:[1,3] },
  sound: { list:[0,0], explain:[1,1], hear:[1,1], far:[1,1], vary:[1,1], blend:[2,2], room:[0,0], ears:[1,1], live:[1,1], now:[0,0], quiet:[0,0] },
  way: { bases:[0,0], why:[3,3], find:[5,5], at:[5,5], ship:[2,2], lanes:[0] },
  happenings: { now:[0,0], span:[0,1], next:[0,1], last:[0,1], kinds:[0,0] },
  physics: { ground:[0,0], light:[0,2], shapes:[0,0], sweep:[3,3], frames:[0,0], orbits:[0,0], ray:[0,2], motion:[1,1] },
  particles: { inspect:[1,2], levels:[1,2] },
  ...each(v => v.actions && { [v.name]: v.actions }),
};
/** What the bare engine answers (ui/bare-agent.ts): the example it runs there and what it needs first. */
const LONGEST_IDLE_S = 600;
export const onBare = {
  help:['help view'], open:['open --bare'], close:['close --session NAME','an open visit'], mcp:['mcp'],
  state:['state'], where:['where'], frame:['frame'], fps:['fps'], lod:['lod'],
  views:['views'], view:['view volume'], time:['time step 1'],
  go:['go star'], turn:['turn 20 -10'], lens:['lens 1.2'], page:['page'], shader:['shader list'],
  stop:['stop'], look:['look --out a.png','a chip or software, the twin draws nothing'], film:['film path.json --strip --out strip.png','a chip or software, the twin draws nothing'],
  see:['see --page bare','open with page bare'], hand:['hand press Fill','open with page bare'], faults:['faults --within 900','open with page bare'],
  step:['step pass','a held frame (stop)'], passes:['passes','a held frame (stop)'], dump:['dump chosen','a held frame (stop)'], run:['run'],
  goto:['goto galaxy','a visited star (go star)'], tp:['tp 1 2 3'], speed:['speed 2'], seed:['seed'], debug:['debug on'], copy:['copy','the page of a person: the text goes to its clipboard'], export:['export'], clear:['clear'],
  orbit:['orbit'], walk:['walk','a visited star (go star)'], set:['set camera.fovYDeg 40'], check:['check camera.widthPx>0'], survey:['survey systems --n 5'], doctor:['doctor'],
  buffer:['buffer read Marks --rows 0:4'], texture:['texture list'],
  records:['records vary building:alpine-loft 7 0.6'], way:['way bases'], gen:['gen steps system:42'], happenings:['happenings kinds','a visited star (go star)'], particles:['particles inspect snow 81234 --at 14'], physics:['physics motion quadruped --at 2'], sound:['sound hear footstep --stuff ground=snow'], stamp:['stamp','a page opened with ?stamp=1'],
  compare:['compare a.json b.json','two saved answers'], diff:['diff before.json after.json','two recordings'],
  stats:['stats before.json','a recording'], sheet:['sheet a.png --out sheet.html','saved files'], read:['read camera.widthPx'], plugs:['plugs'],
  ...each(v => ({ [v.name]: [v.example, ...v.needs ? [v.needs] : []] })),
};
/** Verbs the bare engine does not answer, each with why. A verb stands here or in `onBare` (tests/unit/bare-verbs.test.mjs). */
export const notOnBare = {
  proof:'The proof tour is a page of the old engine. The proofs of the bare engine are tests/unit/almagest-bare-proof.test.mjs',
  hunt:'Reserved for the vanishing hunter, which is not made yet for either engine',
  bench:'Not in yet: the suites are of the old engine. On the bare engine profile frame and profile load measure',
  watch:'Not in yet: profile frame tells of one frame what each part takes', record:'Not in yet: profile load tells of the frames of an arrival',
  pixel:'Not in yet: what X Y tells what stands at a point of the picture',
};
export const verbs = entries.map(([name, words, help, example, options = '', on = all]) => ({
  name, words, help, example, on, bare: Object.hasOwn(onBare,name),
  ...(onBare[name] && {bareExample:onBare[name][0], ...onBare[name][1] && {needs:onBare[name][1]}}), arguments: argumentsOf(name,words),
  options: Object.fromEntries(options.split(' ').filter(Boolean).map(k => [k, name==='dump' && k==='as' ? 'json|csv|f32|png' : fields[k]])),
  ...(actions[name] && {actions:Object.keys(actions[name])}),
  ...(subcommands[name] && {devices:subcommands[name]}),
}));
export function devices({name,args,flags}) {
  const v = verbs.find(v=>v.name===name);
  if (flags?.bare && v.bare && v.name !== 'see' && v.name !== 'hand' && v.name !== 'faults') return all;
  return v.devices && Object.hasOwn(v.devices,args[0]) ? v.devices[args[0]] : v.on;
}
export const common = Object.fromEntries(['on','soft','session','json','scene','schema','page','bare'].map(k => [k, fields[k]]));
export const wordsOf = (s) => (s.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(w => w.replace(/^(['"])(.*)\1$/, '$2'));
export function nearest(word, choices) {
  const distance = candidate => {
    let row = Array.from({ length: word.length + 1 }, (_, i) => i);
    for (const c of candidate) {
      const next = [row[0] + 1];
      for (let i = 0; i < word.length; ++i) next.push(Math.min(row[i + 1] + 1, next[i] + 1, row[i] + Number(c !== word[i])));
      row = next;
    }
    return row.at(-1);
  };
  return choices.map(s => [s, distance(s)]).sort((a,b) => a[1] - b[1])[0]?.[0] ?? 'help';
}
/** An answer as text. What text cannot hold is a fault of whoever answers, not a value that goes missing. */
export const asText = value => JSON.stringify(value, function (key, v) {
  if (typeof v === 'function' || typeof v === 'symbol') throw Error(`The answer holds a ${typeof v} at ${key || 'its top'}, beside ${Object.keys(this).filter(k => k !== key).slice(0, 4).join(', ') || 'nothing'}. An answer is data alone`);
  if (typeof v === 'bigint' || typeof v === 'number' && !Number.isFinite(v)) return String(v);
  return ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v) : v;
});
export function usage(message) { throw Object.assign(Error(message), { status: 2 }); }
export function parse(argv) {
  const args = [], flags = Object.create(null);
  for (let i = 0; i < argv.length; ++i) {
    const token = argv[i];
    if (!token.startsWith('--')) { args.push(token); continue; }
    const [key, value] = token.slice(2).split(/=(.*)/s);
    if (!Object.hasOwn(fields,key)) usage(`Unknown --${key}. Try --${nearest(key, Object.keys(fields))}`);
    if (key in flags) usage(`Use --${key} only once`);
    if (key === 'page' && value === undefined && (!argv[i+1] || argv[i+1].startsWith('--')) && ['look','film'].includes(args[0])) flags.page = true;
    else if (fields[key] === 'flag') {
      if (value !== undefined) usage(`Use --${key} alone`);
      flags[key] = true;
    } else {
      const raw = value ?? argv[++i];
      if (!raw || raw.startsWith('--')) usage(`Give --${key} a value in ${fields[key]}`);
      flags[key] = raw;
    }
  }
  const name = args.shift() ?? 'help', verb = verbs.find(v => v.name === name);
  if (!verb) usage(`Unknown command ${name}. Try ${nearest(name, verbs.map(v => v.name))}`);
  const allowed = { ...common, ...verb.options };
  for (const k of Object.keys(flags)) if (!Object.hasOwn(allowed,k)) usage(`Use ${name} with ${Object.keys(allowed).map(k=>'--'+k).join(', ')}`);
  if (flags.schema) return {name,args,flags};
  validateDiagnostics(name,args,flags,usage);
  if (flags.soft && flags.on && flags.on !== 'soft') usage('Choose --soft or --on, not both');
  if (flags.soft) flags.on = 'soft';
  if (name === 'open' && flags.view && !flags.on) flags.on = 'soft';
  if (flags.on && !['chip','soft','twin','screen'].includes(flags.on)) usage(`Try --on ${nearest(flags.on,['twin','soft','chip','screen'])}`);
  if (flags.march) {
    if (flags.session || flags.on && flags.on !== 'soft' || !['split','whole'].includes(flags.march)) usage('Use --march split or --march whole when starting software');
    flags.on = 'soft';
  }
  if (flags.size && !/^[1-9]\d{0,4}x[1-9]\d{0,4}$/.test(flags.size)) usage('Use --size WIDTHxHEIGHT in pixels');
  for (const k of ['seconds','idle','within','height','at','distance']) if (k in flags && (!Number.isFinite(+flags[k]) || k !== 'at' && +flags[k] < 0 || ['idle','seconds','within'].includes(k) && +flags[k] > 2147483)) usage(`Give --${k} a valid number in ${fields[k]}`);
  if (flags.before && flags.after) usage('Choose one of --before and --after');
  if (flags.rows && (!/^\d+:\d+$/.test(flags.rows) || +flags.rows.split(':')[0] >= +flags.rows.split(':')[1])) usage('Use --rows START:END with END excluded');
  if (name === 'close' && args.length === 1 && !flags.session) flags.session = args.shift();
  if (flags.session && !/^[a-f0-9]{24}$/.test(flags.session)) usage('Use --session with the name returned by open');
  if (flags.bare && !verb.bare) usage(`${name} is not in yet on the bare engine. ${notOnBare[name] ?? ''}`);
  if ((flags.seed || flags.change && name === 'open') && !flags.bare) usage('A universe is opened with --seed or --change on the bare engine: add --bare');
  if (flags.seed && !/^\d{1,15}$/.test(flags.seed)) usage('Give --seed a whole number');
  if (flags.on && !flags.bare && verb.on.length && !verb.on.includes(flags.on)) usage(name+' needs --on '+verb.on.join(' or --on '));
  if (args.some(a=>!a.trim())) usage('Give a non-empty value. Try '+verb.example);
  if (!verb.on.length) usage(`${name} is reserved. Run help for available commands`);
  if ((!verb.words || name === 'close') && args.length || !args.length && !(name==='compare' && flags.a) && verb.words && !verb.words.startsWith('[')) usage(`Try ${verb.example}`);
  if (flags.bare && ['buffer','texture'].includes(name) && args[0]==='read' && args.length>1) return { name, args, flags };
  if (flags.bare && name==='dump' && args.length===1) return { name, args, flags };
  if (actions[name] && args.length) {
    const [action,...values] = args;
    if (!Object.hasOwn(actions[name],action)) usage(`Try ${name} ${nearest(action,verb.actions)}`);
    const [min,max = Infinity] = actions[name][action];
    if (values.length < min || values.length > max || ['ray','light'].includes(action) && values.length === 1)
      usage(`Use ${name} ${verb.words}`);
    if (action !== 'run' && flags.with) usage('Use --with with shader run');
    if (action !== 'read' && (flags.rows || flags.as || flags.before || flags.after)) usage('Use '+name+' read NAME for a selection');
    if (flags.at && name === 'physics' && !['orbits','frames','motion'].includes(action)) usage('Use --at with physics orbits, frames or motion');
    if (['light','ray'].includes(action) && values.some(x=>!Number.isSafeInteger(+x) || +x<0)) usage('Give integer pixel coordinates');
    if (name === 'particles' && values[1] !== undefined && !(action === 'inspect' ? /^-?\d+$/ : /^\d+(\.\d+)?$/).test(values[1])) usage('Use particles inspect DESIGN NUMBER or particles levels DESIGN METRES');
    if (action === 'sweep' && values.some(x=>!Number.isFinite(+x))) usage('Use physics sweep DX DY DZ in metres');
    if (flags.seconds && name !== 'sound' && !ofSystem.has(name) && action !== 'cpu') usage('Use --seconds with profile cpu');
    if (action === 'run' && (!flags.with || flags.on === 'chip')) usage('Use shader run KERNEL --with rows.json --on twin or --on soft');
    if (name === 'texture' && action === 'read' && !/\.(png|f32)$/.test(flags.out ?? '')) usage('Use --out FILE.png or FILE.f32');
  }
  if (!flags.bare && !(name==='compare' && flags.a) && (ofSystem.has(name) || ['dump','survey','diff','doctor','stats','turn','lens','pixel','compare','film','help','speed','seed','debug','read','lod'].includes(name))) {
    if (args.length > verb.arguments.length || args.length < verb.arguments.filter(x=>!x.optional).length) usage('Try '+verb.example);
    for (const [i,arg] of args.entries()) {
      const {type,unit} = verb.arguments[i];
      if (type === 'number' && !Number.isFinite(+arg) || type === 'integer' && !Number.isSafeInteger(+arg))
        usage(`Give ${name} a ${type} in ${unit}. Try ${verb.example}`);
    }
  }
  if (flags.bare && (name === 'export' || name === 'copy')) return { name, args, flags };
  if (name === 'go' && flags.height && args.length !== 2) usage('Use go LATITUDE LONGITUDE --height METRES in a system');
  if (name === 'set' && args.length < 2) usage('Try '+verb.example);
  if (name === 'time' && ['step','set'].includes(args[0]) && (args.length!==2 || !Number.isFinite(+args[1]))) usage('Use time '+args[0]+' SECONDS');
  if (+flags.idle > LONGEST_IDLE_S) usage(`A session may lie idle for ${LONGEST_IDLE_S} seconds at most`);
  if (flags.idle && !+flags.idle || flags.seconds && !+flags.seconds || flags.within && !+flags.within && name !== 'check') usage('Give a positive duration in seconds');
  return { name, args, flags };
}
