// #import ../../light/sky/sky-layers.wgsl

// What pixels would otherwise each work out for themselves, once a frame.
// First, for up to 16384 sources of the field in the order of the CPU's
// records (light-cone.ts; wide fields have more), six rows: the knots of an
// irregular galaxy, and how far its light too sharp for the cells goes.
// Then a row for each tile of 16 pixels: which nearby galaxies its rays may
// meet, and whether any foreground star.
const KNOT_ROWS = 6u;
const KNOT_SOURCES = 16384u;
@group(0) @binding(26) var<storage,read> prepared: array<vec4u>;
@group(0) @binding(27) var<storage,read_write> prepared_out: array<vec4u>;

@compute @workgroup_size(64)
fn field_knots(@builtin(global_invocation_id) id: vec3u) {
  let base = u32(field[3].w+field[u32(field[3].w)].w);
  let header = field[base];
  // The first bin's list follows the last record.
  let records = (u32(field[base+1u].x)-4u*u32(header.z))/8u;
  if (header.w<=0. || id.x>=min(records,KNOT_SOURCES)) { return; }
  let j = base+u32(header.z)+2u*id.x;
  let phase = field[j+1u].z;
  let idx = u32(field[j].w);
  let shape = field[idx+1u];
  let reach = min(field[j+1u].w,sharp_reach(field[idx].w*field[j].z/sqrt(obs.flux_cfg.x),shape,phase));
  let wave = knot_wave(shape.w);
  let whole = knot_of(0,phase,wave).light+knot_of(1,phase,wave).light+knot_of(2,phase,wave).light;
  for (var k=0u; k<3u; k++) {
    let knot = knot_of(i32(k),phase,wave);
    prepared_out[KNOT_ROWS*id.x+2u*k] = bitcast<vec4u>(vec4f(knot.at,knot.width,reach));
    prepared_out[KNOT_ROWS*id.x+2u*k+1u] = bitcast<vec4u>(vec4f(knot.light/whole,0));
  }
}

fn tile_row(px: vec2u) -> u32 { return KNOT_ROWS*KNOT_SOURCES+px.y/16u*((u32(obs.screen_cfg.x)+15u)/16u)+px.x/16u; }

// A normalised pinhole ray moves at most 1/f per pixel, and the furthest
// centre is sqrt(2)*7.5 pixels away. A galaxy's residual is a projection onto
// the ray's normal plane, so its change is at most distance * sin(angle).
@compute @workgroup_size(8,8)
fn field_tests(@builtin(global_invocation_id) id: vec3u) {
  let px = 16u*id.xy;
  if (any(px>=vec2u(obs.screen_cfg.xy))) { return; }
  let ray = pixel_to_world_dir(vec2f(px)+8.);
  let turn = 11./obs.reserved0.y+4e-6;
  let pitch = sqrt(obs.flux_cfg.x);
  var row = vec4u(0);
  let base = u32(field[3].w);
  let header = field[base];
  for (var i=0u; i<min(64u,u32(header.x)); i++) {
    let obj = field[base+1u+3u*i];
    let offset = obj.xyz-camera_eye_world_3d(obs)*header.y;
    let distance = length(offset);
    let residual = offset-dot(offset,ray)*ray;
    let bound = max(6.*obj.w,3.25*pitch*distance/206264.806) + distance*turn;
    if (dot(residual,residual)<=bound*bound) { row[i/32u] |= 1u<<(i%32u); }
  }
  if (u_sky.foreground_cfg.x>.5 && pitch<1.75 && foreground_near(ray,turn,pitch,obs.counts_pad.y)) { row.z = 1u; }
  prepared_out[tile_row(px)] = row;
}

// The deep field at this pixel, or on this cell of two pixels, from the bins
// of 16 pixels the CPU lists its sources in. Pixels draw the sharp parts only
// and have a list for them, one or two sources long; the cells' lists hold
// three or four. That is too little to share in a group: its barriers and
// cleared memory cost more than the reads they save.
fn tiled_field(p_px: vec2f) -> vec3f {
  let pitch = sqrt(obs.flux_cfg.x);
  let d = (p_px-u_sky.lens_centre.xy)*pitch;
  let pixel = select(p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0)), p_px, catalogue_sky());
  let dens = clamp(u_sky.wave_and_flags.y,0.0,2.5);
  let density = dens * smoothstep(0.0,0.06,dens) / 0.35;
  let base = u32(field[3].w+field[u32(field[3].w)].w);
  let header = field[base];
  let cell = floor(pixel/16.);
  // The unresolved mean belongs to the cells.
  let mean = field[3].rgb*density*select(1.,0.,field_part==FIELD_PIXELS);
  if (header.w<=0. || any(cell<vec2f(0)) || any(cell>=header.xy)) { return mean; }
  let lists = vec4u(field[base+1u+u32(cell.x+header.x*cell.y)]);
  let list = select(lists.xy,lists.zw,field_part==FIELD_PIXELS);
  var sum = vec3f(0);
  for (var i=list.x; i<list.x+list.y; i++) {
    // Test the support before copying the whole source.
    var near = cone_reach(base,header,i,pitch);
    let row = KNOT_ROWS*(u32(near.w)/2u);
    let known = row<KNOT_ROWS*KNOT_SOURCES;
    if (known && field_part==FIELD_PIXELS) { near.z = bitcast<f32>(prepared[row].w); }
    let delta = pixel-near.xy;
    if (dot(delta,delta) >= near.z*near.z) { continue; }
    let hit = cone_source(base,header,i);
    let re = hit.source.w*hit.pos.z;
    if (!known || hit.shape.z<=.5 || re<=.8*pitch) { sum += cone_light(hit,pixel,pitch); continue; }
    // cone_light, with the knots read.
    let d2 = dot(delta,delta)/(hit.axes.w*hit.axes.w);
    if (d2>=1.) { continue; }
    let uv = pitch*vec2f(dot(delta,hit.axes.xy),dot(delta,vec2f(-hit.axes.y,hit.axes.x)));
    var knots = vec3f(0);
    for (var k=0u; k<3u; k++) {
      let knot = bitcast<vec4f>(prepared[row+2u*k]);
      knots += bitcast<vec4f>(prepared[row+2u*k+1u]).rgb*field_gauss(uv-re*vec2f(1,hit.shape.x)*knot.xy,vec2f(re*knot.z),pitch);
    }
    sum += cone_flux(hit,d2)*mix(vec3f(field_smooth(uv,re,hit.shape,pitch,hit.axes.z)),knots,knot_share(re,pitch,hit.axes.z));
  }
  return mix(mean,sum,header.w);
}
