import { SURVEY_PRESETS } from '../photometric/generated/config';
import { compile, currentGraph, graph, library, type Stage } from '../graph/observe';
import { filmDevice } from '../photometric/film/device';
import { instrumentFor } from '../rosse-core/camera-state';
import type { RendererSession } from '../session/renderer-session';
import { element as el, observeButton as button } from './fields';
import type { ViewerHistory } from './history';
import type { Control } from './schema';
import { editor } from './observe-editor';
import './observe.css';

export function installObserve(session:RendererSession, controls:Control[], history:ViewerHistory, changed:()=>void) {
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
      list.append(filters,table);
      const selected=currentGraph(o).device;
      function filter(type:string) {
        filters.replaceChildren(...['All devices','Electronic','Film','Instant'].map(v=>button(v,()=>filter(v),v===type)));
        table.replaceChildren();
        for (const d of library) {
          const stock='film' in d ? filmDevice(d.film) : null;
          const medium=stock ? stock.reflection ? 'Instant' : 'Film' : 'Electronic';
          if (type!=='All devices' && type!==medium) continue;
          const row=button('',()=>{
            const plan=compile(graph(d));
            edit(()=>plan.install(session));
            close();
          },selected===d);
          row.append(el('b','',d.name),el('span','',stock ? stock.lens.focalMm+' mm · ISO '+stock.stock.params.iso :
            'survey' in d ? d.press && d.survey!=='custom_bands' && d.survey!=='custom_lambda'
              ? SURVEY_PRESETS[d.survey].bandIds.map(id=>id.split('.').at(-1)).join(' / ') : d.ideal ? '4 m · BVI + Hα' : d.survey==='sdss_opt' ? '2.5 m · i r g' :
              d.survey==='jwst_nircam' ? '6.5 m · F335M / F200W / F115W' : '2.4 m · BVI + Hα' : ''),
            el('small','',medium),el('span','','Use  ↗'));
          table.append(row);
        }
      }
      filter('All devices');
      dialog.append(list,el('p','og-foot','Retains scene and pointing. Film uses estimated response and a tracked manual exposure.'));
    }
    if (!dialog.open) dialog.showModal();
  }
  const field=(id:string)=>controls.find(c=>c.id===id)!;
  function refresh(visible:boolean) {
    body.hidden=!visible;
    if (!visible) return;
    const g=currentGraph(o);
    const instrument=instrumentFor(o);
    const film='film' in g.device ? filmDevice(g.device.film) : null;
    const fixed=film && film.lens.fRange![0]===film.lens.fRange![1];
    const mode=film && (o.filmAutomatic ?? true) ? o.filmProgram ?? (fixed?'Auto':'Tv') : 'M';
    const top=el('div','og-header');
    top.append(el('b','','Imaging device'),button('Browse library',()=>show()));
    const name=el('div','og-header');
    name.append(el('strong','',g.device.name),button('Open graph ↗',()=>show('Exposure')));
    const strip=el('div','og-strip');
    for (const n of g.nodes.slice(2)) strip.append(button(n.id==='Processing'?'Process':n.id,()=>show(n.id)));
    const modes=el('div','og-strip modes');
    for (const m of ['M','Av','Tv','P','Auto'] as const) {
      const option=button(m,()=>edit(()=>{
        o.filmAutomatic=m!=='M';
        o.filmProgram=m==='M'?undefined:m;
        if (film && m==='Tv' && (o.filmSeconds??0)>film.body.shutterS![1]!) o.filmSeconds=1/60;
      }),mode===m);
      option.ariaPressed=String(mode===m);
      option.title=film ? ({M:'Manual',Av:'Aperture priority',Tv:'Shutter priority',P:'Program · target 1/125 s',Auto:'Auto · reciprocal focal length'})[m] : 'Manual exposure · instrument gain';
      option.disabled=!film || (!!fixed && m!=='M' && m!=='Auto');
      modes.append(option);
    }
    const grid=el('div','og-grid');
    function dial(label:string, value:string|number, unit:string, id?:string) {
      const cell=el('label','og-dial');
      cell.append(el('small','',label));
      const c=id && field(id);
      if (c && c.range) {
        const input=el('input');
        const [min,max,step]=c.range;
        Object.assign(input,{type:'number',inputMode:'decimal',value,min,max,step:'any'});
        input.ariaLabel=label;
        input.onchange=()=>{
          if (!Number.isFinite(input.valueAsNumber)) {input.value=String(value);return;}
          const n=Math.max(min,Math.min(max,input.valueAsNumber));
          edit(()=>c.write!(step===1?Math.round(n):n));
        };
        input.onkeydown=e=>{if (e.key==='Enter') input.blur();};
        cell.append(input);
      } else cell.append(el('span','',String(value)));
      cell.append(el('small','',unit));
      grid.append(cell);
    }
    const focal=o.focalLengthM ? o.focalLengthM*1000 :
      session.camera.deviceId===instrument.presetId && session.camera.focalLength_mm
        ? session.camera.focalLength_mm : instrument.focalLengthM*1000;
    dial('Focal length',film?.lens.focalMm??Number(focal.toFixed(2)),'mm',
      !film && field('focalLength_mm').visibleWhen!()?'focalLength_mm':undefined);
    const seconds=Number(Number(field(film?'filmSeconds':'exposureTimeSec').read!()).toPrecision(6));
    if (film) {
      const manual=mode==='M'||mode==='Av';
      dial('Aperture',fixed?film.lens.fRange![0]!:manual?o.filmAperture??1.8:'Auto','ƒ',!fixed && manual?'filmAperture':undefined);
      const timed=mode==='M'||mode==='Tv';
      dial('Shutter',timed?seconds:'Auto','s',timed?'filmSeconds':undefined);
      dial('ISO · meter',o.filmIndex??film.stock.params.iso,'EI','filmIndex');
    } else {
      dial('Aperture',field('apertureDiameterM').read!() as number,'m','apertureDiameterM');
      dial('Shutter',seconds,'s','exposureTimeSec');
      dial('ISO',instrument.detectorType.toUpperCase(),'fixed');
    }
    const meter=el('label','og-meter',film?'Metering':'Stretch metering');
    const select=el('select');
    const choices=film?field('filmMeter'):field('meteringMode');
    for (const [title,value] of Object.entries(choices.options!)) select.append(new Option(title,String(value)));
    select.value=String(choices.read!()??'centre_weighted');
    select.onchange=()=>edit(()=>{choices.write!(select.value);if (!film) o.autoExposure=true;});
    meter.append(select);
    const total=Number(field('stackCount').read!());
    const note=film ? (mode==='M'?'Manual · ISO affects metering only': 'Metered · '+mode) +
      (o.filmTracking?' · Tracked':' · Untracked') :
      total+' × '+seconds+' s   ·   '+Number((seconds*total).toFixed(3))+' s / band   ·   Manual capture';
    body.replaceChildren(top,name,strip,modes,grid,meter,el('p','og-foot',note));
    if (film && mode!=='M') {
      reading.textContent=session.renderer.filmReading || 'Metering…';
      body.append(reading);
    }
  }
  return {body,refresh,updateMeter:()=>{
    if (reading.isConnected && session.renderer.filmReading) reading.textContent=session.renderer.filmReading;
  }};
}
