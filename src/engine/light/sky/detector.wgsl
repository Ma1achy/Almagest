// #import ./bindings.wgsl
// #import ./hash.wgsl

// Poisson arrivals in fixed 16x16 native-pixel cells. Exponential waiting
// times keep existing events in place as the shutter stays open longer.
// The union of three filter exposures has three times the single-band rate.
fn particle_charge(p: vec2f, seed: u32, area: f32) -> vec3f {
  let det = u32(u_cam_opt.opt3.w);
  let ir = det >= 2u;
  let seconds = select(u_cam_opt.exposure.y,auto_exp_ro[0],u_cam_opt.exposure.w>0.5);
  let rate = u_cam_opt.opt3.x * seconds;
  var electrons = vec3f(0);
  if (rate <= 0.0) { return electrons; }
  let scale = select(1.0, 6.0, det == 1u);
  // Unresolved bins and very long integrations: approximate each event
  // by its integrated charge, bounding work independent of field width.
  if (area > 1.0 || rate > 0.025) {
    let addr = bitcast<vec2u>(vec2i(floor(p)));
    for (var b = 0u; b < 3u; b++) {
      let h = pcg3d_sky(addr.x,addr.y,seed ^ (887u+b));
      electrons[b] = scale*1200.0*photon_count(rate*area,h);
    }
    return electrons;
  }
  let cell = vec2i(floor(p/16.0));
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let key = cell + vec2i(x,y);
      let stream = pcg3d_sky(bitcast<u32>(key.x),bitcast<u32>(key.y),seed ^ 887u);
      var remaining = 768.0*rate;
      for (var i = 0u; i < 64u; i++) {
        let h = pcg3d_sky(stream.x,stream.y,stream.z+i);
        remaining += log(max(u32_to_u01(h.z),1e-8));
        if (remaining < 0.0) { break; }
        let d = p - (vec2f(key)+vec2f(u32_to_u01(h.x),u32_to_u01(h.y)))*16.0;
        if (dot(d,d) > 256.0) { continue; }
        let shape = pcg3d_sky(h.x,h.y,h.z);
        let angle = 6.2831853*u32_to_u01(shape.x);
        let along = vec2f(cos(angle),sin(angle));
        let incidence = u32_to_u01(shape.y);
        let span = select(12.0,24.0,det == 1u)*pow(incidence,4.0);
        let t = clamp(dot(d,along),-0.5*span,0.5*span);
        let bits = pcg3d_sky(shape.x,shape.y,shape.z);
        let bend = (u32_to_u01(bits.x)-0.5)*abs(t);
        let r = d-along*t-vec2f(-along.y,along.x)*bend;
        let width = select(0.46,0.62,ir);
        // Normalise the Gaussian cross-section plus two half-disc ends.
        // Longer paths ionise more silicon. Allow local straggling.
        let w = 2.506628*width;
        let bead = pcg3d_sky(bits.x,u32(t+16.0),bits.y);
        let energy = scale*(550.0+600.0*u32_to_u01(shape.z)+210.0*span);
        var charge = energy*(0.8+0.4*u32_to_u01(bead.x))*exp(-0.5*dot(r,r)/(width*width))/(w*(span+w));
        if (ir && u32_to_u01(bits.y) < 0.001) {
          // Rare compact snowballs or broader Si:As showers.
          let radius = select(1.4,3.0,det == 3u);
          let r2 = dot(d,d)/(radius*radius);
          charge = 105000.0*exp(-1.6*r2)+4200.0*exp(-0.3*r2);
        }
        electrons[bits.z % 3u] += charge;
      }
    }
  }
  return electrons;
}

fn optical_at(p: vec2<f32>) -> vec3<f32> {
  let xy = vec2<u32>(clamp(floor(p),vec2<f32>(0),obs.screen_cfg.xy-1.0));
  return telescope_pixel(xy.y*u32(obs.screen_cfg.x)+xy.x).xyz;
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

fn column_spill(cell: vec2<i32>, pitch: f32, area: f32,
                conversion: vec3<f32>, background: vec3<f32>, well: vec3f) -> vec3<f32> {
  var spill = vec3<f32>(0);
  // Split the expected overflow up and down the CCD column. Each successive
  // pair receives at most two wells. Bound the gather to keep the pass local.
  if (u_cam_opt.opt3.z > 0.5 && u_sky.sky_fx_cfg.w > 0.0 && area == 1.0) {
    for (var i = -12; i <= 12; i++) {
      if (i == 0) { continue; }
      let pos = obs.screen_cfg.xy*0.5 + vec2<f32>(cell+vec2<i32>(0,i))*pitch;
      if (pos.y >= obs.screen_cfg.y || pos.y+pitch <= 0.0) { continue; }
      let incident = pixel_flux(pos,pitch)*conversion + background;
      spill += clamp(0.5*(incident-well)-f32(abs(i)-1)*well,vec3<f32>(0),well)*u_sky.sky_fx_cfg.w;
    }
  }
  return spill;
}

fn exposure_count() -> u32 {
  return u32(select(u_cam_opt.sampling.w,auto_exp_ro[4],u_cam_opt.exposure.w>.5));
}

fn exposure_dose() -> f32 {
  if (u_cam_opt.exposure.w<=.5) { return 1.; }
  let pupil = u_cam_opt.exposure.x / auto_exp_ro[1];
  return pupil*pupil*auto_exp_ro[0]/u_cam_opt.exposure.y;
}

fn exposure_background(dose: f32) -> vec3f {
  // A variable aperture changes the photon rate, never the dark current.
  let time = select(1.,auto_exp_ro[0]/u_cam_opt.exposure.y,u_cam_opt.exposure.w>.5);
  return u_cam_opt.background.xyz*dose + u_cam_opt.band_dark.xyz*(time-dose);
}

fn field_transmission(cell: vec2i, loss: f32, inverse_radius_squared: f32) -> f32 {
  let r = vec2f(cell) + vec2f(.5);
  return 1. - loss * min(1.,dot(r,r) * inverse_radius_squared);
}

fn expose(cell: vec2<i32>, flux: vec3<f32>, units: f32, area: f32, pitch: f32, phase: u32, phases: u32) -> vec3<f32> {
  let key = bitcast<vec2<u32>>(cell);
  let read_rms = u_cam_opt.band_read.xyz;
  // Apply before shot noise, clipping and flat-field correction. The
  // dark rate is independent of illumination. Treat the spill stencil
  // as local compared with the scale of the vignetting profile.
  let dose = exposure_dose() * field_transmission(cell,u_cam_opt.band_gain.w,u_cam_opt.band_read.w);
  let conversion = u_cam_opt.conversion.xyz * units * dose;
  let background = exposure_background(dose);
  let well = u_cam_opt.band_well.xyz;
  // Independent Poisson processes for source, sky and dark add in charge.
  var mean = max(flux,vec3<f32>(0))*conversion + background;
  mean += column_spill(cell, pitch, area, conversion, background, well);
  let gain = u_cam_opt.band_gain.xyz;
  let count = exposure_count();
  // Independent Poisson exposures add exactly for the ideal counter
  // (no well, read noise or ADC). Keep per-exposure cosmic rays separate.
  if (u_cam_opt.opt1.x > 0.5 && u_sky.artefact_cfg.x != 3.0 &&
      (count > 1u || (count == 1u && all(well == vec3f(0))))) {
    // Keep the single exposure on the same random stream as stack read 0.
    let seed = select(obs.counts_pad.y ^ u_cam_opt.frame,
                      pcg3d_sky(obs.counts_pad.y,u_cam_opt.frame,0u).x,count==1u);
    let total = ideal_counts(mean*f32(count),key,seed);
    return (total/f32(count)-background)/conversion;
  }
  // ACS/WFC: ~2% of pixels affected per 1000 s, about nine pixels
  // per primary track at the adopted event flux (docs/cosmic-rays.md).
  let maskProbability = 1.-exp(-9.*u_cam_opt.opt3.x*auto_exp_ro[0]);
  // Far from saturation the Poisson charges of a stack add exactly and the
  // summed Gaussian read variance is Nσ². Draw the whole stack at once and
  // aggregate quantisation as for a spatial bin above one native pixel.
  // Retain the full per-frame path for particles and possible overflow.
  let reads = (count+phases-1u-phase)/phases;
  if (reads>1u && all(well>vec3f(0)) && u_sky.artefact_cfg.x!=3. && all(mean+12.*sqrt(mean)<well)) {
    let seed = pcg3d_sky(obs.counts_pad.y,u_cam_opt.frame,phase).x;
    var recorded=vec3f(0);
    for (var b=0u; b<3u; b++) {
      let h=pcg3d_sky(key.x,key.y,seed ^ (b*0x9e3779b9u));
      var kept=f32(reads);
      // Reads lost to particle masks, at least one surviving.
      if (phases>1u) { kept -= min(kept-1.,small_count(kept*maskProbability,pcg3d_sky(h.x,h.y,seed))); }
      let samples=area*kept;
      let electronic=sqrt(samples*read_rms[b]*read_rms[b]+(samples-1.)*gain[b]*gain[b]/12.);
      let g=normal_pair(h);
      let charge=photon_draw(mean[b]*samples,h,g.x);
      recorded[b]=round((charge+electronic*g.y)/gain[b])*gain[b]/samples;
    }
    return (recorded-background)/conversion;
  }
  var stack = vec3<f32>(0);
  var accepted = vec3f(0);
  var lowest = vec3f(3.4e38);
  // One-sided model sigma clipping in electrons. The noiseless scene
  // supplies the expectation even for small stacks and bright stars.
  let electronic = sqrt(read_rms*read_rms*area + (area - 1.0)*gain*gain/12.0);
  let expected = select(mean, min(mean,well),well > vec3f(0));
  let limit = expected*area + 5.0*sqrt(expected*area + electronic*electronic + gain*gain/12.0) + 3.0;
  for (var e = phase; e < count; e += phases) {
    let seed = pcg3d_sky(obs.counts_pad.y,u_cam_opt.frame,e).x;
    var hit = vec3<f32>(0);
    if (u_sky.artefact_cfg.x == 3.0) {
      hit = particle_charge(vec2<f32>(cell)+0.5,seed,area);
    }
    for (var b = 0u; b < 3u; b++) {
      let h = pcg3d_sky(key.x,key.y,seed ^ (b*0x9e3779b9u));
      // In normal dithered stacks model the rejected particle masks directly.
      // Explicit cosmic-ray mode instead deposits tracks and clips below.
      // At coarse mosaic scales a masked native pixel costs a negligible
      // fraction of a bin. Keep a fallback if a phase loses all its reads.
      let masked = phases>1u && u_sky.artefact_cfg.x!=3. &&
        u32_to_u01(pcg3d_sky(h.x,h.y,seed).z)<maskProbability;
      let g = normal_pair(h);
      let charge = photon_draw(mean[b]*area,h,g.x) + hit[b];
      var sample = charge;
      if (well[b] > 0.0) {
        let voltage = min(charge, well[b]*area) + electronic[b]*g.y;
        sample = round(voltage/gain[b])*gain[b];
      }
      lowest[b] = min(lowest[b],sample);
      if (masked || (count >= 3u && u_sky.artefact_cfg.x == 3.0 && sample > limit[b])) { continue; }
      stack[b] += sample;
      accepted[b] += 1.0;
    }
  }
  // Fall back to the least contaminated sample if every read was flagged.
  let combined = select(lowest,stack/max(accepted,vec3f(1)),accepted > vec3f(0));
  return (combined/area-background)/conversion;
}

// The cone mosaic is not a square lattice. Where a cone spans several
// pixels, place each cone at a fixed random offset in its cell, blend the
// shot noise of the nearest cones by distance, and restore the variance of
// one cone. Neither tiles nor a regular blend then show as a grid. The
// optical image is already sampled per pixel. Near one cone per pixel each
// pixel exposes a cone of its own: area weights would beat at
// 1/|1-1/pitch| pixels. A pixel wider than a cone bins its cones.
fn retinal_image(p: vec2<f32>, centre: vec2<f32>, pitch: f32, units: f32) -> vec3<f32> {
  let flux = optical_at(p);
  if (pitch < 2.) {
    return expose(vec2<i32>(floor(p)-floor(centre)),flux,units,max(1.,1./(pitch*pitch)),pitch,0u,1u);
  }
  let u = (p-centre)/pitch;
  let cell = floor(u);
  var noise = vec3f(0);
  var weight = 0.;
  for (var i=0u; i<9u; i++) {
    let c = cell+vec2f(f32(i%3u),f32(i/3u))-1.;
    let cone = cone_position(vec2i(c));
    let d = u-cone;
    // Compact support: the window always holds every cone within 1.25
    // cells, and some cone always lies within 1.06, so no seam or gap.
    let w = pow(max(0.,1.-dot(d,d)/1.5625),2.);
    let mean = optical_at(centre+cone*pitch);
    noise += w*(expose(vec2<i32>(c),mean,units,1.,pitch,0u,1u)-mean);
    weight += w*w;
  }
  return flux+noise/sqrt(weight);
}

// `flux` is the optical image at p, already in hand.
fn detector_image(p: vec2<f32>, flux: vec3f) -> vec3<f32> {
  let pitch = u_cam_opt.sampling.x;
  let centre = obs.screen_cfg.xy*0.5;
  // Ideal pixels coincide exactly with the raster, even on odd-sized tiers.
  // Centre-relative binning would straddle two pixels on an odd axis.
  if (u_cam_opt.opt1.x > 0.5) {
    return expose(vec2<i32>(floor(p)-floor(centre)),flux,1.0,1.0,1.0,0u,1u);
  }
  let units = u_cam_opt.sampling.y;
  let lo = (p-0.5-centre)/pitch;
  // The retina is seen directly, never resampled onto a display grid.
  if (u_cam_opt.opt3.y > .5) { return retinal_image(p,centre,pitch,units); }
  // A very wide field can contain millions of native pixels per fragment.
  // Bin independent charges analytically in that limit (uniform illumination).
  if (pitch < 0.25) {
    return expose(vec2<i32>(floor(lo)),flux,units,1.0/(pitch*pitch),pitch,0u,1u);
  }
  // Space CCDs: repeat a half-native-pixel box dither. Integrate the scene
  // once per phase, then drizzle each group onto the common sky grid.
  // A wide mosaic above already integrates the unresolved phases.
  let count = exposure_count();
  let phases = detector_phases();
  var result = vec3f(0);
  for (var phase=0u; phase<phases; phase++) {
    let shift = phase_shift(phase,phases);
    let reads = (count+phases-1u-phase)/phases;
    result += f32(reads)/f32(count)*resample_phase(centre+shift*pitch,lo-shift,pitch,units,phase,phases);
  }
  return result;
}

// Gruen et al. (2015) Eq. 3.2, retaining only the two charges
// adjoining a boundary. Exchanging the cells reverses the transfer.
fn boundary_transfer(a: vec3f, b: vec3f, shift: f32) -> vec3f {
  return (0.5 * shift) * (b - a) * (b + a);
}

fn displaced_flux(pos: vec2f, pitch: f32, units: f32, flux: vec3f) -> vec3f {
  let shift = vec2f(u_cam_opt.band_well.w,u_cam_opt.band_dark.w);
  if (all(shift == vec2f(0))) { return flux; }
  let dose = exposure_dose();
  let rate = u_cam_opt.conversion.xyz * units * dose;
  let bg = exposure_background(dose);
  let well = u_cam_opt.band_well.xyz;
  let q = clamp(flux*rate+bg,vec3f(0),well);
  var delta = vec3f(0);
  for (var i=0u; i<4u; i++) {
    let axis = i/2u;
    let d = select(vec2f(pitch,0),vec2f(0,pitch),axis==1u);
    let next = pos + select(d,-d,i%2u==1u);
    if (any(next+pitch<=vec2f(0)) || any(next>=obs.screen_cfg.xy)) { continue; }
    let other = clamp(pixel_flux(next,pitch)*rate+bg,vec3f(0),well);
    delta += boundary_transfer(q,other,shift[axis]);
  }
  return flux + delta/max(rate,vec3f(1e-30));
}

fn resample_phase(centre: vec2f, lo: vec2f, pitch: f32, units: f32, phase: u32, phases: u32) -> vec3f {
  // Near native sampling, fit the effective resampling footprint to
  // clipped blank-sky covariance. Only redistribute the stochastic
  // residual. The source PSF and confusion retain full pixel overlap.
  let drop = mix(u_sky.wave_and_flags.x,1.,smoothstep(.05,.3,abs(pitch-1.)));
  let inset = .5*(1.-drop);
  var residual = vec3f(0);
  var norm = 0.;
  let hi = lo + 1.0/pitch;
  var sum = vec3<f32>(0);
  for (var y = floor(lo.y); y < hi.y; y += 1.0) {
    for (var x = floor(lo.x); x < hi.x; x += 1.0) {
      let addr = vec2<f32>(x,y);
      let weight = (min(hi,addr+1.0)-max(lo,addr))*pitch;
      let pos = centre+addr*pitch;
      let flux = displaced_flux(pos,pitch,units,pixel_flux(pos,pitch));
      let observed = expose(vec2<i32>(addr),flux,units,1.0,pitch,phase,phases);
      if (drop<1.) {
        let w = max(vec2f(0),min(hi,addr+1.-inset)-max(lo,addr+inset));
        residual += w.x*w.y*(observed-flux);
        norm += w.x*w.y;
        sum += weight.x*weight.y*flux;
      } else {
        sum += weight.x*weight.y*observed;
      }
    }
  }
  return sum + residual/max(1e-8,norm);
}

// Preview a dithered stack on the ideal camera's output grid. For equal
// inverse variances and uniform subpixel phases, a one-pixel square drop
// spills integral_0^.5 x dx = 1/8 into each neighbour in one dimension.
// Physical cameras already integrate native pixel overlaps above. Keep
// the unresampled calibrated detector available for linear readback.
fn stack_preview(p: vec2f) -> vec3f {
  if (u_cam_opt.opt1.x < .5 || u_cam_opt.sampling.w <= 1.0) {
    return detector_image(p,optical_at(p));
  }
  var flux = vec3f(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let weight = select(.125,.75,x==0)*select(.125,.75,y==0);
      let q = clamp(p+vec2f(f32(x),f32(y)),vec2f(.5),obs.screen_cfg.xy-.5);
      flux += weight*detector_image(q,optical_at(q));
    }
  }
  return flux;
}

// Oversampled detectors have far fewer physical samples than display pixels.
// Reuse the spent telescope input, keeping the optical output for redraws.
// Separate bindings keep the fragment view read-only.
@group(0) @binding(19) var<storage,read_write> cell_output: array<vec4f>;
@group(0) @binding(20) var<storage,read> cell_input: array<vec4f>;

fn cell_extent() -> vec2u {
  // Two guard cells per side cover both the jittered cone window and
  // quarter-cell dithers at a clipped edge.
  return 2u*(vec2u(ceil(.5*obs.screen_cfg.xy/u_cam_opt.sampling.x))+2u);
}

fn cell_index(p: vec2u, size: vec2u, phase: u32) -> u32 {
  return (phase*size.y+p.y)*size.x+p.x;
}

fn phase_shift(phase: u32, phases: u32) -> vec2f {
  return select(vec2f(0),vec2f(f32(phase%2u),f32(phase/2u))*.5-.25,phases>1u);
}

fn detector_phases() -> u32 {
  return select(1u,4u,u_sky.foreground_cfg.y>.5 && exposure_count()>=4u);
}

fn cone_position(cell: vec2i) -> vec2f {
  let key = bitcast<vec2u>(cell);
  let h = pcg3d_sky(key.x,key.y,0x2545f491u);
  return vec2f(cell)+.5+.5*(vec2f(u32_to_u01(h.x),u32_to_u01(h.y))-.5);
}

@compute @workgroup_size(8,8)
fn expose_cells(@builtin(global_invocation_id) id: vec3u) {
  let size = cell_extent();
  let phases = detector_phases();
  if (any(id.xy>=size) || id.z>=phases) { return; }
  let cell = vec2i(id.xy)-vec2i(size/2u);
  let centre = .5*obs.screen_cfg.xy;
  let pitch = u_cam_opt.sampling.x;
  let units = u_cam_opt.sampling.y;
  let index = cell_index(id.xy,size,id.z);
  if (u_cam_opt.opt3.y>.5) {
    let mean = optical_at(centre+cone_position(cell)*pitch);
    cell_output[index] = vec4f(expose(cell,mean,units,1.,pitch,0u,1u)-mean,0);
  } else {
    let pos = centre+phase_shift(id.z,phases)*pitch+vec2f(cell)*pitch;
    let flux = displaced_flux(pos,pitch,units,pixel_flux(pos,pitch));
    cell_output[index] = vec4f(expose(cell,flux,units,1.,pitch,id.z,phases),0);
  }
}

fn sampled_image(p: vec2f) -> vec3f {
  let size = cell_extent();
  let pitch = u_cam_opt.sampling.x;
  let centre = .5*obs.screen_cfg.xy;
  if (u_cam_opt.opt3.y>.5) {
    let u = (p-centre)/pitch;
    var noise = vec3f(0);
    var weight = 0.;
    for (var i=0u; i<9u; i++) {
      let cell = vec2i(floor(u))+vec2i(i32(i%3u),i32(i/3u))-1;
      let d = u-cone_position(cell);
      let w = pow(max(0.,1.-dot(d,d)/1.5625),2.);
      noise += w*cell_input[cell_index(vec2u(cell+vec2i(size/2u)),size,0u)].xyz;
      weight += w*w;
    }
    return optical_at(p)+noise/sqrt(weight);
  }
  // Above two display pixels per cell the drizzle drop is exactly one.
  let phases = detector_phases();
  let count = exposure_count();
  var result = vec3f(0);
  for (var phase=0u; phase<phases; phase++) {
    let lo = (p-.5-centre)/pitch-phase_shift(phase,phases);
    let hi = lo+1./pitch;
    var sum = vec3f(0);
    for (var y=floor(lo.y); y<hi.y; y+=1.) {
      for (var x=floor(lo.x); x<hi.x; x+=1.) {
        let addr = vec2f(x,y);
        let weight = (min(hi,addr+1.)-max(lo,addr))*pitch;
        let index = cell_index(vec2u(vec2i(addr)+vec2i(size/2u)),size,phase);
        sum += weight.x*weight.y*cell_input[index].xyz;
      }
    }
    let reads = (count+phases-1u-phase)/phases;
    result += f32(reads)/f32(count)*sum;
  }
  return result;
}
