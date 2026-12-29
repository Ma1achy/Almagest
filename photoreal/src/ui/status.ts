import { optics as lensState } from '../rosse-core/optical-zoom';
import { filmCamera } from '../photometric/film/camera';
import { galaxyScale, renderGrid } from '../photometric/scene/units';
import type { RendererSession } from '../session/renderer-session';
import type { FrameTelemetry } from '../photometric/renderer';

export function createStatus(session: RendererSession) {
  const {camera, obs, debug: debugCfg, perfMonitor} = session;
  const statFps = document.getElementById('stat-fps') as HTMLElement;
  const statGpu = document.getElementById('stat-gpu') as HTMLElement | null;
  const statDrops = document.getElementById('stat-drops') as HTMLElement | null;
  const statSplats = document.getElementById('stat-splats') as HTMLElement;
  const statPool = document.getElementById('stat-pool') as HTMLElement;
  const statBricks = document.getElementById('stat-bricks') as HTMLElement;
  const statCamera = document.getElementById('stat-camera') as HTMLElement;
  const statBand = document.getElementById('stat-band') as HTMLElement;
  const perfSparkline = document.getElementById('perf-sparkline') as HTMLCanvasElement | null;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent');
  const debugLegend = document.getElementById('debug-legend') as HTMLElement;
  const updateDebugLegend = (): void => {
    const chips: [string, string][] = [];
    const sm = obs.shaderDebugMode ?? 0;
    if (sm === 1) {
      chips.push(['#320a5e', 'Low τ_V'], ['#d9483b', 'Mid τ_V'], ['#fcf89e', 'High τ_V > 3']);
    } else if (sm === 2) {
      chips.push(
        ['#ef4444', 'Red Trans T_R'],
        ['#22c55e', 'Green Trans T_G'],
        ['#3b82f6', 'Blue Trans T_B'],
      );
    } else if (sm === 3 || (debugCfg.showOctree && debugCfg.octreeChannel !== 'stars')) {
      // Brick tree levels below the root (shader view: the level each ray first reads).
      chips.push(
        ['#388eff', 'Octree root level'],
        ['#29eb7a', 'Root + 1'],
        ['#ffb824', 'Root + 2'],
        ['#fa3de0', 'Root + 3 and finer'],
      );
      if (debugCfg.showOctree) chips.push(['#9aa4b2', 'Dashed: held for prefetch, off view'], ['#f04040', 'Missing: wanted, no brick']);
    } else if (
      (debugCfg.showSplatEllipses && debugCfg.ellipseColorBy === 'hierarchy') ||
      debugCfg.showHierarchyTree ||
      (debugCfg.showOctree && debugCfg.octreeChannel === 'stars')
    ) {
      // The 4-ary splat hierarchy (lod-cache.ts) and the starfield cells: not the brick tree.
      chips.push(
        ['#388eff', 'Splat hierarchy L0'],
        ['#29eb7a', 'Splat hierarchy L1'],
        ['#ffb824', 'Splat hierarchy L2'],
        ['#fa3de0', 'Splat hierarchy L3+'],
      );
    } else if (
      sm === 4 ||
      (debugCfg.showSplatEllipses && debugCfg.ellipseColorBy === 'component')
    ) {
      chips.push(
        ['#ffc73d', 'MGE Bulge/Ellip'],
        ['#3d8aff', 'Disc'],
        ['#ff7524', 'Bar'],
        ['#eb4728', '7-Oct Curl Dust'],
        ['#ff38b8', 'Strömgren H II'],
        ['#2ef28f', 'Cluster'],
        ['#e0f5ff', 'Point-PSF Star'],
      );
    } else if (sm === 5) {
      chips.push(
        ['#1f8feb', '1–15 Prims'],
        ['#2ee685', '50 Prims'],
        ['#f5c726', '120 Prims'],
        ['#f03324', '220+ Overdraw'],
      );
    } else if (sm === 6) {
      chips.push(
        ['#4f9cff', 'Draine Reflection Nebulae'],
        ['#ffd166', 'Light shafts'],
        ['#ff8c42', 'Backlit Mie Silver-Lining'],
      );
    }
    if (debugCfg.showMortonBricks) {
      chips.push(
        ['#2ee680', 'Brick Subdiv'],
        ['#58a6ff', 'Brick L0'],
        ['#f05252', 'Brick Culled'],
      );
    }
    if (chips.length === 0) {
      debugLegend.classList.add('hidden');
      debugLegend.innerHTML = '';
    } else {
      debugLegend.classList.remove('hidden');
      debugLegend.innerHTML = chips
        .map(
          ([col, lbl]) =>
            `<span class="legend-chip"><span class="legend-swatch" style="background:${col}"></span>${lbl}</span>`,
        )
        .join('');
    }
  };

  function update(tel: FrameTelemetry) {
    const snap = perfMonitor.getSnapshot();
    const h = tel.hierarchy;
    const sf = tel.starfield;
    const lod = snap.lodCounts;
    statFps.textContent = snap.sampleCount
      ? `${snap.fpsMean.toFixed(1)} fps · ${snap.rafP50Ms.toFixed(1)} ms median`
      : 'Awaiting frames';
    if (statGpu) statGpu.textContent = snap.hasGpuTimestamps
      ? `${snap.gpuSpanP50Ms.toFixed(1)} ms median` : 'Timing unavailable';
    if (statDrops) statDrops.textContent = `${snap.cpuP50Ms.toFixed(1)} ms · ${snap.longFramesOver50_0} over 50 ms`;
    statSplats.textContent = [lod.l0, lod.l1, lod.l2, lod.l3Plus].map(n => n.toLocaleString()).join(' / ');
    statPool.textContent = `${h.residentBlocks * 4} blocks · ${sf.cachedCells} cells`;
    statBricks.textContent = `${h.visibleBricks} visible · ${h.culledBricks} culled`;
    statFps.title = `95th percentile ${snap.rafP95Ms.toFixed(1)} ms · 99th percentile ${snap.rafP99Ms.toFixed(1)} ms`;
    if (statGpu && snap.lastGpuPasses) {
      const gp = snap.lastGpuPasses;
      statGpu.title = `Sort ${gp.splatsCullSortMs.toFixed(1)} · Raster ${gp.rasterMs.toFixed(1)} · Volume ${gp.volumetricsMs.toFixed(1)} · Sky ${gp.composeMs.toFixed(1)} ms`;
    }
    if (perfSparkline) {
      perfMonitor.renderGraphToCanvas(perfSparkline, accent);
    }

    const distance = (camera.orbitDistance ?? 0) * galaxyScale(session.params);
    const label = distance >= 1000 ? (distance/1000).toPrecision(4)+' Mpc'
      : distance >= 1 ? distance.toPrecision(4)+' kpc' : (distance*1000).toPrecision(4)+' pc';
    const optics = obs.filmDevice && obs.filmDevice !== 'telescope'
      ? filmCamera(camera,obs.filmDevice,obs.filmCrop,obs.filmPresentation) : camera;
    const lens = lensState(camera,obs);
    const angular = renderGrid(session.params,optics,obs).pixelScaleArcsec;
    statCamera.textContent = (camera.mode === 'fly' ? 'Fly' : 'Orbit · '+label)
      + ' · '+angular.toPrecision(3)+'″/px · '+lens.focal.toPrecision(4)+' mm' + (lens.modded(lens.focal) ? ' · Modded' : '')
      + ((camera.digitalZoom ?? 1)>1 ? ' · crop '+camera.digitalZoom?.toFixed(2)+'×' : '');
    statBand.textContent = obs.filmDevice && obs.filmDevice !== 'telescope' ? 'Emulsion response' :
      [obs.presentMode === 0 ? 'Linear' : obs.enableLensing ? 'Lensed' : '', ...obs.bandIds.map((id, i) => obs.surveyPreset === 'custom_lambda'
      ? obs.bandLabels[i] : id.split('.').pop()?.toUpperCase())].filter(Boolean).join(' · ');
  }
  return {update, updateDebugLegend};
}
