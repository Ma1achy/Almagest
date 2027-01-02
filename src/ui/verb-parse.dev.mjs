import { diagnosticOptions, validateDiagnostics } from './inspect/diagnostic-options.mjs';

const all = ['twin', 'soft', 'chip', 'screen'];
const LONGEST_IDLE_S = 600;
const pagePicture = name => name === 'look' || name === 'film';

export const wordsOf = s => (s.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(w => w.replace(/^(['"])(.*)\1$/, '$2'));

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
  const begins = candidate => { let n = 0; while (n < word.length && word[n] === candidate[n]) n++; return n; };
  return choices.map(s => [s, distance(s), begins(s)]).sort((a, b) => a[1] - b[1] || b[2] - a[2])[0]?.[0] ?? 'help';
}

export const asText = value => JSON.stringify(value, function (key, v) {
  if (typeof v === 'function' || typeof v === 'symbol') throw Error(`The answer holds a ${typeof v} at ${key || 'its top'}, beside ${Object.keys(this).filter(k => k !== key).slice(0, 4).join(', ') || 'nothing'}. An answer is data alone`);
  if (typeof v === 'bigint' || typeof v === 'number' && !Number.isFinite(v)) return String(v);
  return ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v) : v;
});

export function usage(message) { throw Object.assign(Error(message), { status: 2 }); }

export function buildVerbSystem(plugs) {
  const cards = plugs.flatMap(p => p.verbs ?? []).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
  const each = part => Object.assign({}, ...cards.map(part));
  const fields = {
    ...each(v => v.flags),
    ...diagnosticOptions, on: 'twin|soft|chip|screen', session: 'session name', soft: 'flag', json: 'flag', title: 'flag', idle: 'seconds',
    march: 'split|whole on software startup', size: 'widthxheight px', view: 'view name', out: 'file', page: 'URL, live, local, or built for the built page of this tree. Alone on look or film, include the interface', built: 'folder of a built page (or set ALMAGEST_BUILT)', band: 'band id or three comma-separated ids',
    within: 'seconds', rays: 'rays through each pixel to wait for', why: 'flag', arrive: 'flag', as: 'WGSL struct or scalar', rows: 'first:end (exclusive)',
    before: 'pass label', after: 'pass label', with: 'input JSON file', seconds: 'seconds', at: 'seconds', spot: 'latitude,longitude in degrees on a body', aim: 'bearing,pitch in degrees', stand: 'X,Y,Z in kiloparsecs from the centre of a galaxy', lens: 'vertical field of view in degrees', ticks: 'integer clock ticks (2^-32 s)',
    seed: 'universe seed', change: 'name=value[,name=value] to make again with', kind: 'kind or body id', distance: 'metres', height: 'metres', strip: 'flag', settled: 'flag', scene: 'place or address',
    place: 'causes of a place: warmth=K,pull=m/s2,air=Pa,light=W/m2,tech=craft, and life or peoples to allow what is imagined',
    here: 'flag', medium: 'air, water or gas by name', stuff: 'slot=material[,slot=material]', wet: 'share of pores filled, 0 to 1', pull: 'gravity of the place, m/s2', number: 'which of many, a whole number', many: 'how many together',
  };
  const parameters = each(v => v.inputs && { [v.name]: v.inputs });
  function argumentsOf(name, words) {
    if (!words) return [];
    return (parameters[name] ?? words.replace(/^\[(.*)\]$/, '$1?')).split(' ').map(spec => {
      const [key, type = 'string', unit] = spec.split(':');
      return { word: key.replace(/\?$/, ''), type, unit, optional: key.endsWith('?') };
    });
  }
  const actions = each(v => v.actions && { [v.name]: v.actions });
  const onBare = Object.fromEntries(cards.filter(v => !v.notOnBare).map(v => [v.name, [v.example, ...v.needs ? [v.needs] : []]]));
  const notOnBare = Object.fromEntries(cards.filter(v => v.notOnBare).map(v => [v.name, v.notOnBare]));
  const verbs = cards.map(v => {
    const words = v.words ?? '', optionNames = [...new Set([...v.options ?? [], ...v.calculates ? ['within'] : [], ...Object.keys(v.flags ?? {})])];
    return {
      name: v.name, words, help: v.help, example: v.photographExample ?? v.example, on: v.on ?? all, bare: !v.notOnBare,
      ...(!v.notOnBare && { bareExample: v.example, ...v.needs && { needs: v.needs } }),
      arguments: argumentsOf(v.name, words),
      options: Object.fromEntries(optionNames.map(k => [k, v.flags?.[k] ?? fields[k]])),
      ...(v.actions && { actions: Object.keys(v.actions).filter(action => action !== '*') }),
      ...(v.devices && { devices: v.devices }),
    };
  });
  function devices({ name, args }) {
    const v = verbs.find(v => v.name === name);
    if (v.bare && !['see', 'hand', 'faults', 'record'].includes(v.name)) return all;
    return v.devices && Object.hasOwn(v.devices, args[0]) ? v.devices[args[0]] : v.on;
  }
  const common = Object.fromEntries(['on', 'soft', 'session', 'json', 'scene', 'schema', 'page', 'built'].map(k => [k, fields[k]]));

  function parse(argv) {
    const args = [], flags = Object.create(null);
    for (let i = 0; i < argv.length; ++i) {
      const token = argv[i];
      if (!token.startsWith('--')) { args.push(token); continue; }
      const [key, value] = token.slice(2).split(/=(.*)/s);
      if (!Object.hasOwn(fields, key)) usage(`Unknown --${key}. Try --${nearest(key, Object.keys(fields))}`);
      if (key in flags) usage(`Use --${key} only once`);
      const next = argv[i + 1];
      if (key === 'page' && value === undefined && (!next || next.startsWith('--') || !args.length && pagePicture(next))) flags.page = true;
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
    if (flags.page === true && !pagePicture(name)) usage(`Give --page a value in ${fields.page}`);
    const allowed = { ...common, ...verb.options };
    for (const k of Object.keys(flags)) if (!Object.hasOwn(allowed, k)) usage(`Use ${name} with ${Object.keys(allowed).map(k => '--' + k).join(', ')}`);
    if (flags.schema) return { name, args, flags };
    validateDiagnostics(name, args, flags, usage);
    if (flags.soft && flags.on && flags.on !== 'soft') usage('Choose --soft or --on, not both');
    if (flags.soft) flags.on = 'soft';
    if (name === 'open' && !flags.scene && ['height', 'distance', 'lens', 'aim', 'at', 'ticks', 'spot', 'stand', 'arrive'].some(key => flags[key] !== undefined)) usage('Use --scene with flight options at open');
    if (name === 'open' && flags.view && !flags.on) flags.on = 'soft';
    if (flags.on && !['chip', 'soft', 'twin', 'screen'].includes(flags.on)) usage(`Try --on ${nearest(flags.on, ['twin', 'soft', 'chip', 'screen'])}`);
    if (flags.hands && (!/^[1-6]$/.test(flags.hands) || flags.on && flags.on !== 'twin' || flags.march))
      usage('Use --hands 1 to 6 with --on twin: the makers of the page and of its frame worker together, one each at least');
    if (flags.march) {
      if (flags.session || flags.on && flags.on !== 'soft' || !['split', 'whole'].includes(flags.march)) usage('Use --march split or --march whole when starting software');
      flags.on = 'soft';
    }
    if (flags.size && !/^[1-9]\d{0,4}x[1-9]\d{0,4}$/.test(flags.size)) usage('Use --size WIDTHxHEIGHT in pixels');
    for (const k of ['seconds', 'idle', 'within', 'height', 'at', 'distance']) if (k in flags && (!Number.isFinite(+flags[k]) || k !== 'at' && +flags[k] < 0 || ['idle', 'seconds', 'within'].includes(k) && +flags[k] > 2147483)) usage(`Give --${k} a valid number in ${fields[k]}`);
    if (flags.before && flags.after) usage('Choose one of --before and --after');
    if (flags.rows && (!/^\d+:\d+$/.test(flags.rows) || +flags.rows.split(':')[0] >= +flags.rows.split(':')[1])) usage('Use --rows START:END with END excluded');
    if (name === 'close' && args.length === 1 && !flags.session) flags.session = args.shift();
    if (flags.session && !/^[a-f0-9]{24}$/.test(flags.session)) usage('Use --session with the name returned by open');
    if (!verb.bare) usage(`${name} is not in yet on the bare engine. ${notOnBare[name] ?? ''}`);
    if (flags.seed && !/^\d{1,15}$/.test(flags.seed)) usage('Give --seed a whole number');
    const supported = devices({ name, args });
    if (flags.on && supported.length && !supported.includes(flags.on)) usage(name + ' needs --on ' + supported.join(' or --on '));
    if (args.some(a => !a.trim())) usage('Give a non-empty value. Try ' + verb.example);
    if (!verb.on.length) usage(`${name} is reserved. Run help for available commands`);
    if ((!verb.words || name === 'close') && args.length || !args.length && !(name === 'compare' && flags.a) && verb.words && !verb.words.startsWith('[')) usage(`Try ${verb.example}`);
    if (flags.format !== undefined && !['png', 'f32'].includes(flags.format)) usage('Use --format png or f32');
    if (name === 'texture' && args[0] === 'read') {
      if (flags.out && !/\.(png|f32)$/.test(flags.out)) usage('Use --out FILE.png or FILE.f32');
      if (flags.out && flags.format && !flags.out.endsWith('.' + flags.format)) usage('Match --format to the --out extension');
    }
    if (['buffer', 'texture'].includes(name) && args[0] === 'read' && args.length > 1) return { name, args, flags };
    if (actions[name] && args.length) {
      const [action, ...values] = args;
      const bounds = Object.hasOwn(actions[name], action) ? actions[name][action] : actions[name]['*'];
      if (!bounds) usage(`Try ${name} ${nearest(action, verb.actions)}`);
      const [min, max = Infinity] = bounds;
      if (values.length < min || values.length > max)
        usage(`Use ${name} ${verb.words}`);
      if (action !== 'run' && flags.with) usage('Use --with with shader run');
      if (action !== 'read' && (flags.rows || flags.as || flags.before || flags.after)) usage('Use ' + name + ' read NAME for a selection');
      if (flags.at && name === 'physics' && !['orbits', 'frames', 'motion'].includes(action)) usage('Use --at with physics orbits, frames or motion');
      if (name === 'particles' && values[1] !== undefined && !(action === 'inspect' ? /^-?\d+$/ : /^\d+(\.\d+)?$/).test(values[1])) usage('Use particles inspect DESIGN NUMBER or particles levels DESIGN METRES');
      if (action === 'sweep' && values.some(x => !Number.isFinite(+x))) usage('Use physics sweep DX DY DZ in metres');
      if (action === 'run' && (!flags.with || flags.on === 'chip')) usage('Use shader run KERNEL --with rows.json --on twin or --on soft');
      if (name === 'texture' && action === 'read' && !/\.(png|f32)$/.test(flags.out ?? '')) usage('Use --out FILE.png or FILE.f32');
    }
    if (name === 'export' || name === 'copy') return { name, args, flags };
    if (name === 'set' && args.length < 2) usage('Try ' + verb.example);
    if (name === 'time' && ['step', 'set'].includes(args[0]) && (args.length !== 2 || !Number.isFinite(+args[1]))) usage('Use time ' + args[0] + ' SECONDS');
    if (+flags.idle > LONGEST_IDLE_S) usage(`A session may lie idle for ${LONGEST_IDLE_S} seconds at most`);
    if (flags.idle && !+flags.idle || flags.seconds && !+flags.seconds || flags.within && !+flags.within && name !== 'check') usage('Give a positive duration in seconds');
    for (const check of cards.find(v => v.name === name)?.checks ?? []) if (!check.holds({ args, flags })) usage(check.say);
    return { name, args, flags };
  }

  return { onBare, notOnBare, verbs, devices, common, parse };
}
