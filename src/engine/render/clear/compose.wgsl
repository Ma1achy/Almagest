// #import ./events.wgsl
// #import ./coating.wgsl

@group(0) @binding(5) var<storage, read_write> radiance_buf: array<ClearRadiancePixel>;

struct ClrRayJob {
  origin: vec3f,
  mediumIdx: i32,
  dir: vec3f,
  bounce: u32,
  weight: vec3f,
  primary: u32,
  seeDisc: bool,
}

@compute @workgroup_size(64, 1, 1)
fn clearWorkStats(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x < 8u) {
    atomicStore(&work_stats[gid.x], 0u);
  }
}

@compute @workgroup_size(8, 8, 1)
fn composeClearTile(@builtin(global_invocation_id) gid: vec3u) {
  let tilePx = clear_cfg.tilePx;
  let tileOffset = gid.x / tilePx;
  if (tileOffset >= clear_cfg.tileBatch) { return; }
  let tileSlot = clear_cfg.firstTile + tileOffset;
  let tileOrig = tile_data[tileSlot * 4u];
  let px = (tileOrig & 0xffffu) + (gid.x % tilePx);
  let py = (tileOrig >> 16u) + gid.y;
  if (px >= clear_cfg.width || py >= clear_cfg.height) { return; }

  let w = f32(clear_cfg.width);
  let h = f32(clear_cfg.height);
  let focalPx = clear_cfg.focalPx;
  let camDir = clr_camera_ray(px, py);
  let solidAngleSr = clr_pixel_sr(w, h, focalPx, f32(px), f32(py));
  let pxAng = 1.0 / focalPx;
  let pixelIdx = py * clear_cfg.width + px;
  let wls = clr_wls();
  let viewCode = clr_view_code();

  var startOrigin = vec3f(0.0);
  var startMed = clr_detect_med(startOrigin);

  if (clear_cfg.waterlineRadiusM > 0.0) {
    for (var mi = 0u; mi < clear_cfg.clearMedCount; mi++) {
      let mOff = clr_meds_off() + mi * 8u;
      let tagBits = bitcast<u32>(prim_data[mOff + 5u].w);
      let waveSlot = (tagBits >> 12u) & 0xfu;
      if ((tagBits & 0xfu) == 0u && waveSlot > 0u) {
        let p0 = prim_data[mOff];
        let up = p0.xyz;
        let uAx = clr_ortho_u(up);
        let vAx = normalize(cross(up, uAx));
        let domePt = camDir * clear_cfg.waterlineRadiusM;
        let uDome = dot(domePt, uAx);
        let vDome = dot(domePt, vAx);
        let waveRef = clr_wave_height(waveSlot - 1u, 0.0, 0.0, 0.004);
        let waveH = clr_wave_height(waveSlot - 1u, uDome, vDome, 0.004) - waveRef;
        let gapM = dot(domePt, up) - (p0.w + waveH);
        startOrigin = domePt;
        if (gapM < 0.0) {
          startMed = i32(mi);
        } else {
          startMed = -1;
          var baseClimb = prim_data[clr_waves_off() + (waveSlot - 1u) * 27u + 1u].y;
          if (waveSlot == 1u && clr_wave_page_count() > 0u) {
            baseClimb = prim_data[clr_wave_pages_off() + 1u].w;
          }
          if (gapM < baseClimb) { startMed = i32(mi); }
        }
        break;
      }
    }
  }

  var jobs: array<ClrRayJob, 6>;
  var jobCount: u32 = 1u;
  jobs[0] = ClrRayJob(startOrigin, startMed, camDir, 0u, vec3f(1.0), 1u, true);

  var finalRad = vec3f(0.0);
  var primaryTrans = vec3f(1.0);
  var primaryDepth = CLR_FAR_DEPTH;
  var totalSamples: u32 = 0u;
  var firstEmitter: u32 = 0u;
  var pxCrossings: u32 = 0u;
  var pxMaxOverlap: u32 = 0u;
  var pxBendRad: f32 = 0.0;
  var pxTirHit: bool = false;
  var pxOptDepth = vec3f(0.0);
  var pxVolSteps: u32 = 0u;
  var pxBounces: u32 = 0u;
  let upDir = clr_up();

  for (var jobIdx = 0u; jobIdx < 6u; jobIdx++) {
    if (jobIdx >= jobCount) { break; }
    let job = jobs[jobIdx];
    let orig = job.origin;
    let dir = job.dir;
    let curMed = job.mediumIdx;
    let bounce = job.bounce;
    let isPrim = job.primary != 0u;
    if (!isPrim) { pxBounces += 1u; }

    let hits = clr_events(orig, dir, curMed, isPrim, px, py, upDir, solidAngleSr);

    var rayRad = vec3f(0.0);
    var trans = vec3f(1.0);
    var lastM = 0.0;
    var openMed: u32 = 0u;
    var openVol: u32 = 0u;
    let jit = clr_pixel_hash(px, py, bounce * 19u + 3u);

    for (var ei = 0u; ei <= hits.evCount; ei++) {
      if (all(trans <= vec3f(1e-5))) { break; }
      let atEnd = ei == hits.evCount;
      var evDist = hits.opaqueM;
      var evKind = 99u;
      var evSlot = 0u;
      if (!atEnd) {
        let ev = hits.events[ei];
        evDist = ev.distanceM;
        evKind = ev.kind;
        evSlot = ev.slot;
        if (evDist > hits.opaqueM + 1e-4) { break; }
      }

      if (clr_has_pass(CLR_BIT_VOL) && evDist > lastM && (openMed != 0u || openVol != 0u)) {
        let initial = ClrTransport(rayRad, trans, pxOptDepth, pxVolSteps, pxMaxOverlap);
        let path = clr_transport(orig, dir, upDir, lastM, evDist, openMed, openVol, bounce, jit, initial);
        rayRad = path.radiance;
        trans = path.transmission;
        pxOptDepth = path.opticalDepth;
        pxVolSteps = path.steps;
        pxMaxOverlap = path.overlap;
      }

      if (atEnd) { break; }
      lastM = evDist;

      if (evKind == CLR_KIND_MED_ENTER) { openMed |= (1u << evSlot); continue; }
      if (evKind == CLR_KIND_MED_EXIT) { openMed &= ~(1u << evSlot); continue; }
      if (evKind == CLR_KIND_VOL_ENTER) { openVol |= (1u << evSlot); continue; }
      if (evKind == CLR_KIND_VOL_EXIT) { openVol &= ~(1u << evSlot); continue; }

      if (isPrim && evDist < primaryDepth) { primaryDepth = evDist; }
      totalSamples += 1u;

      if (evKind == CLR_KIND_SURF) {
        if (isPrim && evDist <= primaryDepth) { firstEmitter = hits.lSurfEId[evSlot]; }
        rayRad += trans * hits.lSurfRad[evSlot];
        trans *= hits.lSurfTrans[evSlot];
        continue;
      }

      if (evKind == CLR_KIND_PT) {
        if (isPrim && evDist <= primaryDepth) { firstEmitter = hits.lPtEId[evSlot]; }
        rayRad += trans * hits.lPtRad[evSlot];
        trans *= vec3f(1.0 - hits.lPtCov[evSlot]);
        continue;
      }

      if (evKind == CLR_KIND_BRICK) {
        atomicAdd(&work_stats[2], 1u);
        pxCrossings += 1u;
        let bh = hits.nearestBrick;
        let solid = clr_solid(bh, dir, curMed, upDir, pxAng);
        pxOptDepth += solid.opticalDepth;
        rayRad += trans * solid.radiance;
        trans = vec3f(0.0);
        break;
      }

      if (evKind == CLR_KIND_CLEAR) {
        atomicAdd(&work_stats[2], 1u);
        pxCrossings += 1u;
        let hit = hits.clearHits[evSlot];
        let surfId = hits.clearSurfIds[evSlot];
        let sOff = clr_surfs_off() + surfId * 8u;
        let sMeta = bitcast<u32>(prim_data[sOff + 5u].w);
        let sShape = sMeta & 0xfu;
        let matIdx = bitcast<u32>(prim_data[sOff + 6u].w);
        let sInfo = prim_data[sOff + 7u];
        if (isPrim && evDist <= primaryDepth) { firstEmitter = bitcast<u32>(sInfo.x); }

        let m0 = mat_data[matIdx * 8u];
        let m1 = mat_data[matIdx * 8u + 1u];
        let m2 = mat_data[matIdx * 8u + 2u];
        let m3 = mat_data[matIdx * 8u + 3u];
        let m4 = mat_data[matIdx * 8u + 4u];
        let m5 = mat_data[matIdx * 8u + 5u];
        let m6 = mat_data[matIdx * 8u + 6u];
        let m7 = mat_data[matIdx * 8u + 7u];
        let mFlags = bitcast<u32>(m2.w);
        let isBnd = (mFlags & 2u) != 0u;
        let hasFilm = clr_has_pass(CLR_BIT_FILM) && (mFlags & 4u) != 0u;
        let viewOut = -dir;
        let nrm = hit.normal;
        let cosV = clamp(dot(nrm, viewOut), 0.001, 1.0);
        let nIn = clr_med_index(curMed);

        rayRad += trans * m5.xyz;

        if (isBnd || clr_is_pure_slab(matIdx)) {
          let inMed = bitcast<i32>(sInfo.y);
          let exMed = bitcast<i32>(sInfo.z);
          var nextMed = curMed;
          var nOut = m0.x;
          if (isBnd) {
            if (hit.frontFace != 0u) {
              nextMed = select(curMed, inMed, inMed >= 0);
              nOut = m0.x;
            } else {
              nextMed = exMed;
              nOut = clr_med_index(exMed);
            }
          }

          var reflShare = vec3f(0.0);
          var transShare = vec3f(0.0);
          var isTir = false;
          var refrDir = dir;
          var nextOrig = hit.pointM - nrm * (2.0 * CLR_EPS);

          if (isBnd) {
            let eta = nIn / max(1.0, nOut);
            let sin2T = eta * eta * max(0.0, 1.0 - cosV * cosV);
            if (clr_has_pass(CLR_BIT_REFRACT) && sin2T >= 1.0) {
              isTir = true;
              pxTirHit = true;
            } else if (clr_has_pass(CLR_BIT_REFRACT)) {
              let cosT = sqrt(max(0.0, 1.0 - sin2T));
              refrDir = normalize(dir * eta + nrm * (eta * cosV - cosT));
              pxBendRad += acos(clamp(dot(dir, refrDir), -1.0, 1.0));
            }
            if (hasFilm && m5.w > 0.0) {
              let film = clr_film_power(cosV, nIn, nOut, m3.w, m4.w, m5.w, m6.xyz, wls, false, vec3f(1.0));
              reflShare = film.reflected;
              transShare = film.passed;
            } else {
              let bf = select(fresnel(cosV, nOut / nIn), 1.0, isTir);
              reflShare = vec3f(bf);
              transShare = vec3f(1.0 - bf);
            }
            if (clr_has_pass(CLR_BIT_REFRACT)) { transShare *= eta * eta; }
          } else {
            let thickUse = select(0.0, select(m0.z, hit.chordM, hit.chordM > 0.0), clr_has_pass(CLR_BIT_THICK));
            let slab = clr_slab_eval(cosV, nIn, m0.x, thickUse, m1.xyz, hasFilm, m3.w, m4.w, m5.w, m6.xyz, wls);
            isTir = slab.tir != 0u;
            if (isTir) { pxTirHit = true; }
            reflShare = slab.reflectance;
            transShare = slab.transmittance;
            pxOptDepth += m1.xyz * thickUse / max(0.25, cosV);
            if (clr_has_pass(CLR_BIT_REFRACT) && !isTir) {
              let shellT = prim_data[sOff + 2u].w;
              if (sShape == 2u && shellT > 0.0) {
                let etaIn = nIn / m0.x;
                let s2In = etaIn * etaIn * max(0.0, 1.0 - cosV * cosV);
                let cTIn = sqrt(max(0.02, 1.0 - min(0.999, s2In)));
                let dirIn = normalize(dir * etaIn + nrm * (etaIn * cosV - cTIn));
                let insidePath = shellT / max(0.15, cTIn);
                let exitPt = hit.pointM + dirIn * insidePath;
                let nExitOut = normalize(exitPt - prim_data[sOff].xyz);
                let nExitIn = select(-nExitOut, nExitOut, dot(dirIn, nExitOut) < 0.0);
                let cosOut = clamp(-dot(dirIn, nExitIn), 0.0, 1.0);
                let etaOut = m0.x / nIn;
                let s2Out = etaOut * etaOut * max(0.0, 1.0 - cosOut * cosOut);
                if (s2Out < 1.0) {
                  let cTOut = sqrt(max(0.0, 1.0 - s2Out));
                  refrDir = normalize(dirIn * etaOut + nExitIn * (etaOut * cosOut - cTOut));
                } else {
                  refrDir = normalize(dirIn + nExitIn * (2.0 * cosOut));
                }
                pxBendRad += acos(clamp(dot(dir, refrDir), -1.0, 1.0));
                nextOrig = exitPt + refrDir * (2.0 * CLR_EPS);
                if (clr_has_pass(CLR_BIT_THICK)) {
                  let fExit = fresnel(cosOut, nIn / m0.x);
                  var entry = vec3f(1.0 - fresnel(cosV, m0.x / nIn));
                  if (hasFilm) {
                    entry = clr_film_power(cosV, nIn, m0.x, m3.w, m4.w, m5.w, m6.xyz, wls, false, vec3f(1.0)).passed;
                  }
                  transShare = clamp(entry * (1.0 - fExit) * exp(-min(vec3f(80.0), m1.xyz * insidePath)), vec3f(0.0), vec3f(1.0));
                  pxOptDepth += m1.xyz * insidePath;
                }
              } else if (slab.lateralShiftM > 1e-5) {
                let tang = normalize(dir - nrm * dot(dir, nrm));
                nextOrig = hit.pointM + dir * (2.0 * CLR_EPS) + tang * slab.lateralShiftM;
                pxBendRad += atan2(slab.lateralShiftM, max(0.01, thickUse));
              }
            }
          }

          let foam = hit.foamCover;
          var foamRad = vec3f(0.0);
          if (foam > 0.0) {
            let wSlot = (sMeta >> 16u) & 0xffu;
            var fAlb = vec3f(0.85, 0.87, 0.90);
            if (wSlot == 1u && clr_wave_page_count() > 0u) {
              fAlb = prim_data[clr_wave_pages_off() + 1u].xyz;
            } else if (wSlot > 0u) {
              fAlb = prim_data[clr_waves_off() + (wSlot - 1u) * 27u + 2u].xyz;
            }
            for (var li = 0u; li < clear_cfg.lampCount; li++) {
              let lamp = clr_lamp(li, hit.pointM, clr_lamp_extinction(curMed));
              if (all(lamp.flux == vec3f(0.0))) { continue; }
              let toL = lamp.direction;
              let flux = lamp.flux;
              foamRad += (fAlb * flux * max(0.0, dot(nrm, toL))) / CLR_PI;
            }
            if (clr_sky_dome_off() != 0u) {
              foamRad += fAlb * prim_data[clr_sky_dome_off() + 7u].xyz / CLR_PI;
            } else if (clear_cfg.hasSky != 0u) {
              let sOffSky = clr_sky_off();
              foamRad += fAlb * prim_data[sOffSky + 1u].xyz;
            }
          }

          let cw = 1.0 - foam;
          var airVeilT = vec3f(1.0);
          var airVeilA = vec3f(0.0);
          if (curMed < 0 && clr_sky_dome_off() != 0u) {
            let vl = clr_aerial_veil(dir, evDist);
            airVeilT = vl.trans;
            airVeilA = vl.added;
          }
          if (clr_has_pass(CLR_BIT_REFLECT)) {
            for (var li = 0u; li < clear_cfg.lampCount; li++) {
              let lamp = clr_lamp(li, hit.pointM, clr_lamp_extinction(curMed));
              if (all(lamp.flux == vec3f(0.0))) { continue; }
              let toL = lamp.direction;
              let flux = lamp.flux;
              let dL = lamp.distanceM;
              if (dot(nrm, toL) <= 0.0) { continue; }
              let sh = clr_shadow_trans(hit.pointM + nrm * (2.0 * CLR_EPS), toL, dL);
              if (hit.slopeVar > 0.0) {
                let discRad = max(0.0, prim_data[clr_lamp_offset(li)].w - 1.0);
                let glint = clr_disc_response(viewOut, toL, nrm, hit.slopeVar, discRad, nIn, nOut, false, 16u);
                rayRad += trans * airVeilT * cw * flux * sh * glint;
              } else {
                let sp = clr_ggx(nrm, viewOut, toL, m0.w);
                var fSpec = vec3f(fresnel(sp.y, m0.x / nIn));
                if (hasFilm && m5.w > 0.0) { fSpec = clr_thin_film_r(sp.y, nIn, m0.x, m3.w, m4.w, m5.w, m6.xyz, wls); }
                rayRad += trans * airVeilT * cw * fSpec * sp.x * flux * sh;
              }
            }

            if (bounce < clear_cfg.maxBounces && jobCount < 6u && cw > 0.01 && any(reflShare > vec3f(0.004))) {
              if (isBnd && hit.frontFace == 0u && curMed >= 0 && clr_field_for(curMed) && evDist > 20.0) {
                rayRad += trans * (cw * reflShare) * clr_field_radiance(hit.pointM, -dir);
              } else {
                let rDir = normalize(dir - nrm * (2.0 * dot(dir, nrm)));
                let rOrig = hit.pointM + nrm * (2.0 * CLR_EPS);
                jobs[jobCount] = ClrRayJob(rOrig, curMed, rDir, bounce + 1u, job.weight * trans * airVeilT * (cw * reflShare), 0u, false);
                jobCount += 1u;
                atomicAdd(&work_stats[5], 1u);
              }
            }
          }

          if (foam > 0.0) { rayRad += trans * airVeilT * foam * foamRad; }
          if (curMed < 0 && clr_sky_dome_off() != 0u) { rayRad += trans * airVeilA; }
          if (isTir || cw <= 0.01) { trans = vec3f(0.0); break; }

          let roughExit = isBnd && hit.frontFace == 0u && curMed >= 0 && clr_has_pass(CLR_BIT_REFRACT) && hit.slopeVar > 0.0;
          if (roughExit) {
            let sun = clr_sun();
            if (sun.radius > 0.0) {
              let direct = clr_disc_response(viewOut, sun.dir, nrm, hit.slopeVar, sun.radius, nIn, nOut, true, 16u);
              rayRad += trans * cw * sun.flux * direct;
            }
          }

          let bends = isBnd || (clr_has_pass(CLR_BIT_REFRACT) && (clr_len(refrDir - dir) > 1e-5 || clr_len(nextOrig - hit.pointM) > 3.0 * CLR_EPS));
          if (bends && bounce < clear_cfg.maxBounces && jobCount < 6u) {
            jobs[jobCount] = ClrRayJob(nextOrig, nextMed, refrDir, bounce + 1u, job.weight * trans * airVeilT * (cw * transShare), 0u, job.seeDisc && !roughExit);
            jobCount += 1u;
            atomicAdd(&work_stats[4], 1u);
            trans = vec3f(0.0);
            break;
          }
          trans *= airVeilT * cw * transShare;
          continue;
        }

        let surface = clr_coating(hit, sOff, dir, upDir, curMed, bounce);
        pxOptDepth += surface.opticalDepth;
        rayRad += trans * hit.alpha * surface.radiance;
        trans *= vec3f(1.0 - hit.alpha);
        if (hit.alpha >= 0.999) { break; }
      }
    }

    if (any(trans > vec3f(1e-5))) {
      if (clr_field_for(curMed)) {
        let endPt = orig + dir * hits.opaqueM;
        rayRad += trans * clr_field_radiance(endPt, -dir);
        totalSamples += 1u;
      } else {
        let farRad = vec3f(clear_cfg.farR, clear_cfg.farG, clear_cfg.farB);
        var skyRad = clr_sky_eval(dir);
        if (job.seeDisc) { skyRad += clr_disc_radiance(dir); }
        let bg = farRad + skyRad;
        rayRad += trans * bg;
        if (any(bg > vec3f(0.0))) { totalSamples += 1u; }
      }
    }

    finalRad += job.weight * rayRad;
    if (isPrim) { primaryTrans = trans; }
  }

  if (viewCode != 0u) {
    finalRad = clr_debug_view_rad(viewCode, pxCrossings, pxMaxOverlap, pxBendRad, pxTirHit, pxOptDepth, totalSamples, pxVolSteps, pxBounces);
  }

  atomicAdd(&work_stats[0], totalSamples);
  atomicMax(&work_stats[1], totalSamples);
  atomicAdd(&work_stats[7], 1u);

  radiance_buf[pixelIdx] = ClearRadiancePixel(
    finalRad, primaryDepth, primaryTrans, totalSamples, vec2f(0.0), firstEmitter, 0u,
  );
}
