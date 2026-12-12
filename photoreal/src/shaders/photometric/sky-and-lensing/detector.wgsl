// #import ./bindings.wgsl
// #import ./hash.wgsl

// Charge arrives downstream of the photon statistics. Use detector pixels,
// independent of camera zoom, and draw each event from its own seeded cell.
fn particle_charge(p: vec2<f32>, seed: u32) -> vec3<f32> {
  let detector = u32(u_cam_opt.opt3.w);
  let ground = detector == 1u;
  let infrared = detector >= 2u;
  let pitch = select(select(79.0,114.0,ground),92.0,infrared);
  let cell = vec2<i32>(floor(p/pitch));
  var electrons = vec3<f32>(0);
  // Neighbouring cells contribute tracks across boundaries without clipping.
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let key = cell + vec2<i32>(x,y);
      let h = pcg3d_sky(bitcast<u32>(key.x),bitcast<u32>(key.y),seed ^ 887u);
      let centre = (vec2<f32>(key)+vec2<f32>(u32_to_u01(h.x),u32_to_u01(h.y))) * pitch;
      let d = p-centre;
      if (dot(d,d) > 1024.0) { continue; }
      let shape = pcg3d_sky(h.x,h.y,h.z);
      let incidence = u32_to_u01(shape.x);
      let angle = 6.2831853*u32_to_u01(h.z);
      let along = vec2<f32>(cos(angle),sin(angle));
      let normal = vec2<f32>(-along.y,along.x);
      let energy = exp(2.5*u32_to_u01(shape.y));
      // Coarse ground pixels favour compact hits. Oblique CCD crossings
      // leave a long tail of grazing tracks with a kink and uneven ionisation.
      let span = select(21.0,10.0,ground)*pow(incidence,5.5);
      let t = clamp(dot(d,along),0.0,span);
      let bend = (u32_to_u01(shape.z)-0.5)*t*(1.0-t/max(span,0.01));
      let r = d-along*t-normal*(bend+0.24*sin(t*1.45));
      let width = select(0.29,0.42,infrared)+0.18*u32_to_u01(h.y ^ h.z)+0.12*t/max(span,1.0);
      let bead = pcg3d_sky(h.x,u32(t*0.75),h.y);
      let deposit = 0.4+1.5*u32_to_u01(bead.x);
      var charge = select(2600.0,950.0,ground)*energy*deposit*exp(-0.5*dot(r,r)/(width*width));
      if (infrared && incidence > 0.85) {
        // Compact NIRCam snowballs and broader MIRI showers with scattered
        // secondaries. A diffuse charge halo surrounds the high-energy core.
        let radius = select(1.3,3.2,detector == 3u)+0.21*energy;
        let r2 = dot(d,d)/(radius*radius);
        charge = 105000.0*exp(-1.6*r2)+4200.0*exp(-0.13*r2);
        for (var k = 0u; k < 12u; k++) {
          let s = pcg3d_sky(h.z,h.y,k);
          let offset = vec2<f32>(u32_to_u01(s.x),u32_to_u01(s.y))-0.5;
          let delta = d-radius*7.0*offset;
          charge += 16000.0*u32_to_u01(s.z)*exp(-dot(delta,delta));
        }
      }
      // Separate filter exposures can record a hit in only one band.
      var hit = vec3<f32>(0);
      hit[(h.x ^ h.y) % 3u] = charge;
      electrons += hit;
    }
  }
  return electrons;
}

fn normal_pair(h: vec3<u32>) -> vec2<f32> {
  let radius = sqrt(-2.0 * log(max(u32_to_u01(h.x), 5.96e-8)));
  let angle = 6.283185307 * u32_to_u01(h.y);
  return radius * vec2<f32>(cos(angle), sin(angle));
}

// Invert the discrete CDF before the normal approximation is accurate.
// Bound the tail in case f32 summation rounds the CDF just below one.
fn photon_count(mu: f32, u: f32, normal: f32) -> f32 {
  if (mu >= 30.0) { return max(0.0, round(mu + sqrt(mu)*normal)); }
  var mass = exp(-mu);
  var left = u;
  for (var k = 0u; k < 80u; k++) {
    if (left < mass || (mass < 1e-12 && f32(k) > mu)) { return f32(k); }
    left -= mass;
    mass *= mu / f32(k+1u);
  }
  return 80.0;
}

fn optical_at(p: vec2<f32>) -> vec3<f32> {
  let xy = vec2<u32>(clamp(floor(p),vec2<f32>(0),obs.screen_cfg.xy-1.0));
  return telescope_flux[xy.y*u32(obs.screen_cfg.x)+xy.x].xyz;
}

// Integrate the optical image over the same footprint for every fragment
// sharing this detector address. Limit quadrature cost at extreme zoom.
fn pixel_flux(lo: vec2<f32>, pitch: f32) -> vec3<f32> {
  let hi = lo + pitch;
  let first = floor(lo);
  let size = ceil(hi) - first;
  if (all(size == vec2<f32>(1))) { return optical_at(lo); }
  var sum = vec3<f32>(0);
  if (pitch > 8.0) {
    for (var i = 0u; i < 64u; i++) {
      sum += optical_at(lo + (vec2<f32>(f32(i%8u),f32(i/8u))+0.5)*pitch/8.0);
    }
    return sum/64.0;
  }
  for (var y = first.y; y < hi.y; y += 1.0) {
    for (var x = first.x; x < hi.x; x += 1.0) {
      let p = vec2<f32>(x,y);
      let w = min(hi,p+1.0)-max(lo,p);
      sum += optical_at(p)*w.x*w.y;
    }
  }
  return sum/(pitch*pitch);
}

fn expose(cell: vec2<i32>, flux: vec3<f32>, units: f32, area: f32, pitch: f32) -> vec3<f32> {
  let key = bitcast<vec2<u32>>(cell);
  let sensor = u_cam_opt.sensor;
  let pattern = pcg3d_sky(key.x,key.y,u32(sensor.w));
  let column = pcg3d_sky(key.x,0x434f4cu,u32(sensor.w));
  let read_rms = u_cam_opt.background.w;
  let fixed = normal_pair(pattern);
  let response = 1.0 + sensor.y*fixed.x/sqrt(area);
  // Residual bias after zero subtraction. Warm and hot pixels have excess
  // dark current, so their amplitude (but never their location) varies with time.
  let bias = select(0.0,read_rms*(0.05*fixed.y/sqrt(area)+0.1*normal_pair(column).x/pow(area,0.25)), (sensor.x > 0.0));
  let defect = u32_to_u01(pattern.z);
  // Illustrative 0.5 and 20 e-/s defects. Dilute a sparse defect in a bin.
  let probability = min(sensor.x*area,1.0);
  let hot = select(0.0,select(0.5,20.0,(defect < probability*0.1)),(defect < probability))*sensor.z/area;
  let conversion = u_cam_opt.conversion.xyz * units;
  let background = u_cam_opt.background.xyz;
  let well = u_cam_opt.conversion.w;
  // PRNU affects incident photons, including the sky, but not dark current.
  let photons = max(flux,vec3<f32>(0))*conversion + (background - u_cam_opt.dark);
  var mean = photons*response + u_cam_opt.dark + hot;
  // Split the expected overflow up and down the CCD column. Each successive
  // pair receives at most two wells. Bound the gather to keep the pass local.
  if (u_cam_opt.opt3.z > 0.5 && u_sky.sky_fx_cfg.w > 0.0 && area == 1.0) {
    for (var i = -12; i <= 12; i++) {
      if (i == 0) { continue; }
      let pos = obs.screen_cfg.xy*0.5 + vec2<f32>(cell+vec2<i32>(0,i))*pitch;
      if (pos.y >= obs.screen_cfg.y || pos.y+pitch <= 0.0) { continue; }
      let incident = pixel_flux(pos,pitch)*conversion + background;
      mean += clamp(0.5*(incident-well)-f32(abs(i)-1)*well,vec3<f32>(0),vec3<f32>(well))*u_sky.sky_fx_cfg.w;
    }
  }
  let gain = u_cam_opt.sampling.z;
  let count = u32(u_cam_opt.sampling.w);
  var stack = vec3<f32>(0);
  for (var e = 0u; e < count; e++) {
    let seed = pcg3d_sky(obs.counts_pad.y,u_cam_opt.frame,e).x;
    var hit = vec3<f32>(0);
    if (u_sky.artefact_cfg.x == 3.0) {
      hit = particle_charge(vec2<f32>(cell)+0.5,seed);
    }
    for (var b = 0u; b < 3u; b++) {
      let h = pcg3d_sky(key.x,key.y,seed ^ (b*0x9e3779b9u));
      let g = normal_pair(h);
      let charge = photon_count(mean[b]*area,u32_to_u01(h.z),g.x) + hit[b];
      if (well == 0.0) {
        stack[b] += charge/area - background[b];
        continue;
      }
      // A wide bin combines independent ADC errors. The final rounding
      // accounts for one of them and the remainder add gain²/12 each.
      let electronic = sqrt(read_rms*read_rms*area + (area - 1.0)*gain*gain/12.0);
      let voltage = min(charge, well*area) + electronic*g.y + bias*area;
      let adu = round(voltage/gain);
      stack[b] += adu*gain/area - background[b];
    }
  }
  // Keep negative residuals until display stretch. Clipping here biases sky apertures.
  return stack / (conversion*f32(count));
}

fn detector_image(p: vec2<f32>) -> vec3<f32> {
  let pitch = u_cam_opt.sampling.x;
  let centre = obs.screen_cfg.xy*0.5;
  let units = u_cam_opt.sampling.y;
  let lo = (p-0.5-centre)/pitch;
  // A very wide field can contain millions of native pixels per fragment.
  // Bin independent charges analytically in that limit (uniform illumination).
  if (pitch < 0.25) {
    return expose(vec2<i32>(floor(lo)),optical_at(p),units,1.0/(pitch*pitch),pitch);
  }
  let hi = lo + 1.0/pitch;
  var sum = vec3<f32>(0);
  for (var y = floor(lo.y); y < hi.y; y += 1.0) {
    for (var x = floor(lo.x); x < hi.x; x += 1.0) {
      let addr = vec2<f32>(x,y);
      let weight = (min(hi,addr+1.0)-max(lo,addr))*pitch;
      let flux = pixel_flux(centre+addr*pitch,pitch);
      sum += weight.x*weight.y*expose(vec2<i32>(addr),flux,units,1.0,pitch);
    }
  }
  return sum;
}

// The old full-well calibration used integrated stellar flux. Recover it
// locally from the optical image so extinction and pixel phase precede bleed.
fn detector_bleed(px: u32, py: u32) -> vec3<f32> {
  let strength = u_sky.sky_fx_cfg.w;
  if (strength <= 0.01 || u_cam_opt.opt3.z < 0.5) { return vec3<f32>(0); }
  let w = u32(obs.screen_cfg.x);
  let h = u32(obs.screen_cfg.y);
  let well = max(u_cam_opt.opt0.y, 0.85);
  let scale = obs.display_weights.xyz * obs.display_weights.w * 0.008;
  var bleed = vec3<f32>(0);
  for (var y = max(py,280u)-280u; y <= min(py+280u,h-1u); y++) {
    let i = y*w+px;
    let cell = telescope_flux[i].xyz * scale;
    let peak = max(cell.x,max(cell.y,cell.z));
    if (peak < well * 0.025) { continue; }
    // Count a flat-topped maximum only once along each column.
    let above = telescope_flux[max(y,1u)*w-w+px].xyz * scale;
    let below = telescope_flux[min(y+1u,h-1u)*w+px].xyz * scale;
    if ((y>0u && peak <= max(above.x,max(above.y,above.z))) ||
        peak < max(below.x,max(below.y,below.z))) { continue; }
    var charge = vec3<f32>(0);
    for (var row = max(y,3u)-3u; row <= min(y+3u,h-1u); row++) {
      for (var x = max(px,3u)-3u; x <= min(px+3u,w-1u); x++) {
        charge += telescope_flux[row*w+x].xyz;
      }
    }
    charge *= scale;
    let total = max(charge.x,max(charge.y,charge.z));
    let excess = total - well;
    if (excess <= 0.0) { continue; }
    let extent = min(34.0 * sqrt(excess) * strength,280.0);
    let dy = abs(f32(py)-f32(y));
    if (extent <= 1.5 || dy >= extent) { continue; }
    let profile = 1.0-smoothstep(0.22*extent,extent,dy);
    let column = smoothstep(0.025,0.16,peak/total);
    let colour = mix(charge/total,vec3<f32>(1),0.72);
    bleed += colour * (min(excess,18.0)*strength*0.38*column*profile);
  }
  return bleed;
}
