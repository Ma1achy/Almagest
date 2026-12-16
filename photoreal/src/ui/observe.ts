import { shutter } from '../photometric/observe/exposure';
import { alexaSpot } from '../photometric/imax-meter';
import { hardware } from '../graph/hardware';
import { compile, currentGraph, graph, type Stage } from '../graph/observe';
import { filmDevice, trackedSeconds } from '../photometric/film/device';
import { instrumentFor } from '../rosse-core/camera-state';
import type { RendererSession } from '../session/renderer-session';
import { element as el, observeButton as button } from './fields';
import type { ViewerHistory } from './history';
import type { Control } from './schema';
import { editor } from './observe-editor';
import { choices } from './device-picker';
import { chainStrip, openBag } from './film-bag';
import { SURVEY_PRESETS } from '../photometric/spectra';
import './observe.css';

export function installObserve(session:RendererSession, controls:Control[], history:ViewerHistory, changed:()=>void, refreshPanel:()=>void) {
  let active:Stage='Exposure';
  const o=session.obs;
  const body=el('div','observe body-camera');
  const reading=el('p','og-foot');
  const dialog=el('dialog','observe');
  document.body.append(dialog);
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.ariaLabel='Observe';
  let dispose=()=>{};
  function close() {
    dispose();
    dispose=()=>{};
    dialog.replaceChildren();
    if (dialog.open) dialog.close();
  }
  dialog.oncancel=close;
  function edit(fn:()=>void) {
    history.edit(fn);
    changed();
  }
  function show(stage?:Stage) {
    dispose();
    const header=el('div','og-header');
    header.append(el('strong','',stage ? currentGraph(o).device.name : 'Graph library'),
      button('Camera',close),button('Library',()=>show(),!stage),button('Graph',()=>show('Exposure'),!!stage));
    dialog.replaceChildren(header);
    if (stage) {
      dispose=editor(dialog,session,controls,history,changed,stage);
    } else {
      const list=el('div','og-list');
      const filters=el('div','og-filters');
      const table=el('div','og-table');
      const search=el('input','og-search');
      search.type='search';
      search.placeholder='Find a device or band';
      search.ariaLabel=search.placeholder;
      list.append(filters,table);
      const selected=currentGraph(o).device;
      const match=()=>{
        const query=search.value.trim().toLowerCase();
        for (const row of table.querySelectorAll('button')) row.hidden=!row.textContent?.toLowerCase().includes(query);
      };
      search.oninput=match;
      function filter(type:string) {
        filters.replaceChildren(search,...['All devices','Electronic','Film','Instant'].map(v=>button(v,()=>filter(v),v===type)));
        table.replaceChildren();
        for (const d of choices(o.surveyPreset,selected)) {
          const stock='film' in d ? filmDevice(d.film) : null;
          const medium=stock ? stock.reflection ? 'Instant' : 'Film' : 'Electronic';
          if (type!=='All devices' && type!==medium) continue;
          const row=button('',()=>{
            const plan=compile(graph(d));
            active='survey' in d && d.survey.startsWith('custom_') ? 'Filters' : 'Exposure';
            edit(()=>plan.install(session));
            close();
          },selected===d || ('film' in d && 'film' in selected && d.film===selected.film) ||
            ('survey' in d && 'survey' in selected && !selected.ideal && !d.ideal && !selected.press && !d.press &&
              d.survey===selected.survey && (d.view??'mode_a')===(selected.view??'mode_a') &&
              d.instrument===selected.instrument));
          const detail='film' in d ? stock!.lens.focalMm+' mm · ISO '+stock!.stock.params.iso :
            d.instrument && d.instrument in hardware ? hardware[d.instrument as keyof typeof hardware].join(' · ') :
            d.instrument && d.survey.startsWith('custom_') ? 'Use with current filters' :
            d.survey==='custom_lambda' ? 'Choose a wavelength' :
            d.survey==='custom_bands' ? 'Choose each RGB band' : SURVEY_PRESETS[d.survey].bandLabels.join(' · ');
          row.append(el('b','',d.name),el('span','',detail),el('small','',medium),el('span','','Use  ↗'));
          table.append(row);
        }
        match();
      }
      filter('All devices');
      dialog.append(list,el('p','og-foot','Retains scene and pointing. Film uses estimated response and automatic metering by default.'));
    }
    if (!dialog.open) dialog.showModal();
  }
  const field=(id:string)=>controls.find(c=>c.id===id)!;
  function refresh(visible:boolean) {
    body.hidden=!visible;
    if (!visible) return active;
    const g=currentGraph(o);
    const instrument=instrumentFor(o);
    const film='film' in g.device ? filmDevice(g.device.film) : null;
    const fixed=film && film.lens.fRange![0]===film.lens.fRange![1];
    const programmable=!film && ['ideal_space','alexa65'].includes(instrument.presetId);
    const mode=!film ? o.exposureProgram ?? 'M' : film && (o.filmAutomatic ?? true) ? o.filmProgram ?? (fixed?'Auto':'Tv') : 'M';
    const top=el('div','og-header');
    const name=el('div','og-name');
    name.append(el('small','','Imaging device'),el('strong','',g.device.name));
    top.append(name,button('Browse library',()=>show()),button('Open graph ↗',()=>show(active)));
    const strip=el('div','og-strip');
    strip.setAttribute('role','group');
    strip.ariaLabel='Imaging stages';
    for (const n of g.nodes.slice(2)) {
      const tab=button(n.id==='Processing'?'Process':n.id,()=>{
        active=n.id;
        refreshPanel();
        body.querySelector<HTMLElement>('.og-strip .active')?.focus({preventScroll:true});
      },active===n.id);
      tab.ariaPressed=String(active===n.id);
      strip.append(tab);
    }
    const modes=el('div','og-strip modes');
    modes.setAttribute('role','group');
    modes.ariaLabel='Exposure mode';
    const labels={M:'Manual',Av:'Aperture priority',Tv:'Shutter priority',P:'Program',Auto:'Automatic'};
    const replay=film ? !!o.surveyReplay : !o.exposureProgram;
    modes.append(el('small','',replay ? 'Survey replay' : labels[mode]));
    for (const m of ['Auto','M','Av','Tv','P'] as const) {
      if ((fixed || !film && !programmable) && m!=='M' && m!=='Auto') continue;
      const option=button(m==='M'?'Manual':m,()=>edit(()=>{
        o.surveyReplay=undefined;
        if (!film) {
          o.exposureProgram=m;
          if (m==='M') o.exposureTimeSec=shutter(instrument,o.exposureTimeSec ?? instrument.exposureTimeSec);
          o.autoExposure=false;
          if (m==='Auto') o.gainEPerAdu=o.iso=o.stackCount=undefined;
          if (m!=='Av' && m!=='M') o.apertureDiameterM=undefined;
          if (m!=='Tv' && m!=='M') o.exposureTimeSec=undefined;
          return;
        }
        o.filmAutomatic=m!=='M';
        if (m==='Auto') o.stackCount=undefined;
        o.filmProgram=m==='M'?undefined:m;
        if (m==='Tv' && (o.filmSeconds??0)>film.body.shutterS![1]!) o.filmSeconds=1/60;
      }),!replay && mode===m);
      option.ariaPressed=String(!replay && mode===m);
      option.title=labels[m];
      modes.append(option);
    }
    if (!film && instrument.presetId==='alexa65') {
      const spot=button('Auto · spot',async()=>{
        if (session.scriptedRafActive) return;
        spot.disabled=true;
        try {
          const exposure=await alexaSpot(session);
          if (spot.isConnected) edit(()=>session.setObs({...exposure,exposureProgram:'M',iso:800}));
        } catch {
          spot.textContent='Meter unavailable';
        } finally {
          spot.disabled=false;
        }
      });
      modes.append(spot);
    }
    {
      const preset=button('Survey replay',()=>edit(()=>{
        if (film && o.filmDevice && o.filmDevice!=='telescope') {
          o.filmAutomatic=false;
          o.filmProgram=undefined;
          o.filmTracking=true;
          o.filmSeconds=trackedSeconds(o.filmDevice);
          o.filmAperture=film.lens.fRange![0];
          o.stackCount=1;
          o.surveyReplay=true;
          return;
        }
        o.exposureProgram=undefined;
        o.autoExposure=false;
        o.apertureDiameterM=o.iso=o.exposureTimeSec=o.gainEPerAdu=undefined;
        o.stackCount=o.surveyPreset==='custom_bands' || o.surveyPreset==='custom_lambda'
          ? undefined : SURVEY_PRESETS[o.surveyPreset].stackCount;
      }),replay);
      preset.title=film || programmable ? 'Reference exposure for this device' : 'Replay the registered survey integration';
      preset.ariaPressed=String(replay);
      modes.append(preset);
    }
    const help:Partial<Record<Stage,string>>={
      Optics:film ? film.lens.focalMm+' mm lens · '+(fixed?'Fixed at ƒ/'+film.lens.fRange![0]:'Crop sets the recorded area.') :
        instrument.presetId==='alexa65' ? '50 mm · ƒ/'+(.05/(o.apertureDiameterM??instrument.apertureDiameterM)).toFixed(1)+' · EI '+(o.exposureProgram==='Auto'?'Auto':o.iso??800) :
        instrument.presetId==='human_eye' ? 'Pupil diameter · 2–7 mm.' :
        instrument.presetId==='ideal_space' ? 'Focal length sets framing. Aperture sets light collection.' :
        (o.focalLengthM??instrument.focalLengthM)+' m focal length · Fixed survey aperture.',
      Filters:film?'The emulsion sets the spectral response.':o.surveyPreset==='custom_lambda' ?
        'Set the centre wavelength in micrometres.':'Choose the band recorded for each colour.',
      Exposure:g.device.name.startsWith('IMAX')?'24 fps · 180° = 1/48 s. Use tracking for dark skies.':film?'Auto stays within the camera’s shutter range. Tracking compensates for Earth’s rotation. Use a manual tracked exposure for longer times.':programmable ?
        'Reflected light · ISO 2720, K = 12.5. Evaluative metering approximates highlight protection.' :
        (replay ? 'Registered survey timing. ' : 'Auto protects highlights and stacks shorter exposures. ')+
        (instrument.detectorType==='retina'?'One retinal integration.':instrument.presetId==='hst_acs'?'ACS gain 2 e⁻/ADU is calibrated.':instrument.gainEPerAdu+' e⁻/ADU · fixed gain.'),
      Medium:film?'ISO '+film.stock.params.iso+' · Adjust light leaks and grain.' :
        instrument.detectorType.toUpperCase()+' detector · Noise is inherent to the sensor.',
      Processing:film?film.reflection?'Time and temperature control development. Choose a print border in Display.':'The film profile sets development and scanning.' :
        o.surveyPreset==='hst_true_halpha'?'Mix hydrogen emission into the colour image.':'The selected bands form the colour image.',
      Display:film?film.stock.print?'Show the image alone or include the print border.':'The film reader sets the final colour and contrast.':'Adjust the finished image without changing capture.',
    };
    body.replaceChildren(top,modes,strip,el('p','og-help',help[active]));
    if (film) top.after(chainStrip(session,slot=>openBag(session,history,changed,slot).dialog.addEventListener('close',refreshPanel)));
    if (replay && !film && active==='Exposure') {
      const t=Number(field('exposureTimeSec').read!());
      const count=Number(field('stackCount').read!());
      body.append(el('p','og-foot',count+' × '+t+' s · '+(count*t)+' s / band'));
    }
    if ((!film && o.exposureProgram || film && mode!=='M') && active==='Exposure') {
      reading.textContent=film && session.renderer.filmReading || 'Metering…';
      body.append(reading);
    }
    return active;
  }
  let polling=false;
  return {body,refresh,updateMeter:()=>{
    if (!reading.isConnected || polling) return;
    if (o.filmDevice && o.filmDevice!=='telescope') {
      reading.textContent=(session.renderer.filmReading || 'Metering…');
    } else if (o.exposureProgram) {
      polling=true;
      void session.renderer.readExposurePlan().then(([t,n,,iso,count])=>{
        const photo=['ideal_space','alexa65'].includes(instrumentFor(o).presetId);
        reading.textContent=Math.round(count)+' × '+Number(t.toFixed(3))+' s · ƒ/'+n.toFixed(2)+(photo?' · ISO '+Math.round(iso):'');
      }).catch(()=>{ reading.textContent='Metering…'; }).finally(()=>{polling=false;});
    }
  }};
}
