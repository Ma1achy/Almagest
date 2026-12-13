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

fn column_spill(cell: vec2<i32>, pitch: f32, area: f32,
                conversion: vec3<f32>, background: vec3<f32>, well: f32) -> vec3<f32> {
  var spill = vec3<f32>(0);
  // Split the expected overflow up and down the CCD column. Each successive
  // pair receives at most two wells. Bound the gather to keep the pass local.
  if (u_cam_opt.opt3.z > 0.5 && u_sky.sky_fx_cfg.w > 0.0 && area == 1.0) {
    for (var i = -12; i <= 12; i++) {
      if (i == 0) { continue; }
      let pos = obs.screen_cfg.xy*0.5 + vec2<f32>(cell+vec2<i32>(0,i))*pitch;
      if (pos.y >= obs.screen_cfg.y || pos.y+pitch <= 0.0) { continue; }
      let incident = pixel_flux(pos,pitch)*conversion + background;
      spill += clamp(0.5*(incident-well)-f32(abs(i)-1)*well,vec3<f32>(0),vec3<f32>(well))*u_sky.sky_fx_cfg.w;
    }
  }
  return spill;
}

fn expose(cell: vec2<i32>, flux: vec3<f32>, units: f32, area: f32, pitch: f32) -> vec3<f32> {
  let key = bitcast<vec2<u32>>(cell);
  let read_rms = u_cam_opt.background.w;
  var dose = 1.0;
  if (u_cam_opt.exposure.w>0.5) {
    let pupil = u_cam_opt.exposure.x / auto_exp_ro[1];
    dose = pupil*pupil*auto_exp_ro[0]/u_cam_opt.exposure.y;
  }
  let conversion = u_cam_opt.conversion.xyz * units * dose;
  let background = u_cam_opt.background.xyz * dose;
  let well = u_cam_opt.conversion.w;
  // Independent Poisson processes for source, sky and dark add in charge.
  let mean = max(flux,vec3<f32>(0))*conversion + background +
    column_spill(cell, pitch, area, conversion, background, well);
  let gain = u_cam_opt.sampling.z;
  let count = u32(select(u_cam_opt.sampling.w,auto_exp_ro[4],u_cam_opt.exposure.w>.5));
  // Independent Poisson exposures add exactly for the ideal counter
  // (no well, read noise or ADC). Keep per-exposure cosmic rays separate.
  if (u_cam_opt.opt1.x > 0.5 && count > 1u && u_sky.artefact_cfg.x != 3.0) {
    var total = vec3f(0);
    for (var b = 0u; b < 3u; b++) {
      let h = pcg3d_sky(key.x,key.y,obs.counts_pad.y ^ u_cam_opt.frame ^ (b*0x9e3779b9u));
      total[b] = photon_count(mean[b]*f32(count),u32_to_u01(h.z),normal_pair(h).x);
    }
    return (total/f32(count)-background)/conversion;
  }
  // Long, aligned CMOS sequences. Far from saturation the Poisson
  // charges add exactly and the summed Gaussian read variance is Nσ².
  // Aggregate quantisation as for a spatial bin above one native pixel.
  // Retain the full per-frame path for particles and possible overflow.
  if (count>64u && u_cam_opt.exposure.w==1. && well>0. &&
      u_sky.artefact_cfg.x!=3. && all(mean+12.*sqrt(mean)<vec3f(well))) {
    let samples=area*f32(count);
    let electronic=sqrt(samples*read_rms*read_rms+(samples-1.)*gain*gain/12.);
    var recorded=vec3f(0);
    for (var b=0u; b<3u; b++) {
      let h=pcg3d_sky(key.x,key.y,obs.counts_pad.y ^ u_cam_opt.frame ^ (b*0x9e3779b9u));
      let g=normal_pair(h);
      let charge=photon_count(mean[b]*samples,u32_to_u01(h.z),g.x);
      recorded[b]=round((charge+electronic*g.y)/gain)*gain/samples;
    }
    return (recorded-background)/conversion;
  }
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
      let voltage = min(charge, well*area) + electronic*g.y;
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
  // Ideal pixels coincide exactly with the raster, even on odd-sized tiers.
  // Centre-relative binning would straddle two pixels on an odd axis.
  if (u_cam_opt.opt1.x > 0.5) {
    return expose(vec2<i32>(floor(p)-floor(centre)),optical_at(p),1.0,1.0,1.0);
  }
  let units = u_cam_opt.sampling.y;
  let lo = (p-0.5-centre)/pitch;
  // A very wide field can contain millions of native pixels per fragment.
  // Bin independent charges analytically in that limit (uniform illumination).
  if (pitch < 0.25) {
    return expose(vec2<i32>(floor(lo)),optical_at(p),units,1.0/(pitch*pitch),pitch);
  }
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
      let flux = pixel_flux(centre+addr*pitch,pitch);
      let observed = expose(vec2<i32>(addr),flux,units,1.0,pitch);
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
    return detector_image(p);
  }
  var flux = vec3f(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let weight = select(.125,.75,x==0)*select(.125,.75,y==0);
      let q = clamp(p+vec2f(f32(x),f32(y)),vec2f(.5),obs.screen_cfg.xy-.5);
      flux += weight*detector_image(q);
    }
  }
  return flux;
}
