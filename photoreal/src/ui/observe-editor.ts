import { optics } from '../rosse-core/optical-zoom';
import { lookFor } from '../graph/looks';
import { releaseFor } from '../graph/press';
import { compile,currentGraph,type Part,type Stage,type Tap } from '../graph/observe';
import type { RendererSession } from '../session/renderer-session';
import { createField,element as el,observeButton as button } from './fields';
import type { ViewerHistory } from './history';
import type { Control } from './schema';
import { instrumentFor } from '../rosse-core/camera-state';
import { filmDevice } from '../photometric/film/device';
import { previews } from './observe-taps';

const colours={Radiance:'#90ceff',Irradiance:'#68ceb9',Filtered:'#68ceb9',Dose:'#ffcf63',
  Charge:'#ffa86c',Density:'#ffa3b2',Colour:'#b9a0ff',Encoded:'#ddd'};
const captions={raster:'Galaxy raster',scene:'Scene + sky',optics:'Optics · band image',
  calibrated:'Calibrated detector',density:'Developed film',display:'Finished view'};

export function editor(dialog:HTMLDialogElement,session:RendererSession,controls:Control[],history:ViewerHistory,
                       changed:()=>void,selected:Stage) {
  const o=session.obs;
  const tools=el('div','og-tools');
  const layout=el('div','og-layout');
  const viewport=el('div','og-viewport');
  const board=el('div','og-board');
  const inspector=el('div','og-inspector panel-scroll');
  const status=el('div','og-foot');
  status.setAttribute('role','status');
  dialog.append(tools,layout,status);
  layout.append(viewport,inspector);
  viewport.append(board);
  let edit=false, from:Stage|null=null, version=0, timer=0;
  let g=currentGraph(o);
  const images=new Map<Tap,string>();
  const cards=new Map<Stage,HTMLElement>();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  function wires() {
    svg.replaceChildren();
    const base=board.getBoundingClientRect();
    const endpoint=(id:Stage,selector:string)=>{
      const box=cards.get(id)!;
      const rect=box.querySelector(selector)!.getBoundingClientRect();
      const left=rect.left<box.getBoundingClientRect().left+5;
      return {x:(left?rect.left:rect.right)-base.left,y:rect.top+rect.height/2-base.top};
    };
    for (const n of g.nodes) {
      if (!n.source) continue;
      const {x,y}=endpoint(n.source,'.out');
      const {x:u,y:v}=endpoint(n.id,'.in');
      const path=document.createElementNS(svg.namespaceURI,'path');
      const bend=Math.abs(x-u)<3?32:0;
      const d=n.source==='Scene' && n.id==='Optics'
        ? 'M'+x+' '+y+' V16 H'+u+' V'+v
        : 'M'+x+' '+y+' C'+(x+bend)+' '+y+' '+(u+bend)+' '+v+' '+u+' '+v;
      path.setAttribute('d',d);
      path.setAttribute('stroke',colours[n.input!]);
      svg.append(path);
    }
  }
  const observer=new ResizeObserver(wires);
  observer.observe(board);
  function updateImages() {
    for (const img of dialog.querySelectorAll<HTMLImageElement>('img[data-tap]')) {
      const url=images.get(img.dataset.tap as Tap);
      if (url && img.src!==url) img.src=url;
    }
  }
  function batch() {
    const id=++version;
    clearTimeout(timer);
    timer=window.setTimeout(()=>previews(session,new Set(g.nodes.map(n=>n.tap)),()=>id===version,
      (tap,url)=>{images.set(tap,url);updateImages();},
      ()=>{status.textContent='Some previews unavailable · WebGPU required';}),200);
  }
  function preview(n:Part) {
    const img=el('img');
    img.alt='';
    img.dataset.tap=n.tap;
    return img;
  }
  function describe() {
    const f='film' in g.device ? filmDevice(g.device.film) : null;
    const hardware=instrumentFor(o);
    const lens=optics(session.camera,o);
    const names:Record<Stage,string>={
      Scene:o.enableDeepField?'Galaxy + deep field':'Galaxy',
      Propagation:o.directRadiance?'Bypassed':o.enableLensing?o.lensMode??'Lens':'Free space',
      Optics:f?lens.focal+' mm · ƒ/'+(f.reflection?8:o.filmAperture??1.8):
        hardware.lens && o.exposureProgram && !o.apertureDiameterM ? lens.focal+' mm · ƒ/'+hardware.lens.fNumberRange.join('–') :
        hardware.presetId==='ideal_space' && o.exposureProgram && !o.apertureDiameterM ? 'Virtual pupil' : (o.apertureDiameterM??hardware.apertureDiameterM)+' m pupil',
      Filters:f?'Emulsion response':o.bandIds.map(id=>id.split('.').at(-1)).join(' · '),
      Exposure:f?(o.filmAutomatic??true)?o.filmProgram??'Metered':(o.filmSeconds??1/60)+' s':
        o.exposureProgram && o.exposureProgram!=='M' ? o.exposureProgram :
        (o.stackCount??hardware.stackCount)+' × '+(o.exposureTimeSec??hardware.exposureTimeSec)+' s',
      Medium:f?f.stock.id:hardware.detectorType.toUpperCase(),
      Processing:releaseFor(o)?'Presentation processing':f?f.reflection?'Dye transfer':'Scan negative':o.halphaNarrowbandWeight?'BVI + Hα':'Band composite',
      Display:releaseFor(o)?'SDR · '+(o.displayGamut??'srgb'):f?'Film reader':lookFor(o)?.name??(o.tonemapMode==='cinematic_asinh'?'Cinematic':o.tonemapMode??(hardware.presetId==='ideal_space'?'Ideal':'Lupton')),
    };
    for (const [stage,card] of cards) card.querySelector('small')!.textContent=names[stage];
  }
  function inspect() {
    const n=g.nodes.find(p=>p.id===selected)!;
    for (const [stage,card] of cards) card.classList.toggle('selected',stage===selected);
    inspector.replaceChildren(el('small','','INSPECTOR   /   '+n.output),el('h2','',n.id),preview(n),
      el('p','og-caption',captions[n.tap]+(n.tap==='display'?'':n.tap==='density'?' · optical preview':' · asinh preview')));
    updateImages();
    const release=releaseFor(o);
    if (release && n.presentation) {
      inspector.append(el('b','','Presentation processing'));
      for (const step of n.presentation) inspector.append(el('p','',step.name+' · '+step.citation));
      const link=el('a','','Release reference ↗');
      link.href=release.reference;
      link.target='_blank';
      inspector.append(link);
    }
    for (const key of n.controls) {
      const c=controls.find(item=>item.id===key);
      if (!c || c.visibleWhen?.()===false) continue;
      const {row,sync}=createField({...c,id:'graph-'+key},(value,ongoing)=>{
        const apply=()=>c.action ? c.action() : c.write!(value);
        if (ongoing) apply(); else history.edit(apply);
        changed();
        sync();
        if (!c.range) draw(); else {describe();batch();}
      });
      sync();
      for (const input of row.querySelectorAll<HTMLInputElement>('select,input,button')) input.disabled=!edit || !!c.lockedWhen?.();
      inspector.append(row);
    }
    if (n.id==='Medium' && 'film' in g.device) {
      const device=filmDevice(g.device.film);
      inspector.append(el('p','og-caption','ISO '+device.stock.params.iso+' · '+device.stock.source));
    }
    if (!inspector.querySelector('.field')) inspector.append(el('p','og-caption','Fixed by this device and medium.'));
    if (!edit) inspector.append(button('Edit graph',()=>{edit=true;draw(false);}));
  }
  function connect(target:Stage) {
    if (!from) {status.textContent='Choose an output first.';return;}
    const trial=currentGraph(o);
    trial.nodes.find(n=>n.id===target)!.source=from;
    try {
      const plan=compile(trial);
      history.edit(()=>plan.route(o));
      changed();
      from=null;
      draw();
      status.textContent='Connected · '+target;
    } catch (error) {
      status.textContent=String(error)+' · Select another input.';
    }
  }
  function draw(refreshTaps=true) {
    g=currentGraph(o);
    const plan=compile(g);
    dialog.querySelector('strong')!.textContent=g.device.name;
    cards.clear();
    board.replaceChildren(svg);
    tools.replaceChildren(el('small','','SIGNAL FLOW   /   '+plan.passes.length+' STAGES'),
      button('Undo',()=>{history.undo();draw();}),button('Share',()=>{
        document.getElementById('copyLink')!.click();
        status.textContent='Permalink updated in address bar';
      }),button(edit?'Done':'Edit',()=>{edit=!edit;from=null;draw(false);},edit));
    status.textContent=edit?'Choose an output, then an input. Connect Scene directly to Optics to bypass lensing.':'Inspect a stage · Shared passes use the same preview';
    g.nodes.forEach((n,i)=>{
      const card=el('div','og-card');
      const select=button('',()=>{selected=n.id;inspect();inspector.scrollTop=0;});
      select.append(el('b','',String(i+1).padStart(2,'0')+'   '+n.id),preview(n));
      card.append(select,el('small'));
      const port=(out:boolean)=>{
        const type=out?n.output:n.input!;
        const p=button(type,()=>{
          if (!out) return connect(n.id);
          from=n.id;
          status.textContent=n.id+' → '+type+' · Choose an input';
        });
        p.className=out?'out':'in';
        p.style.color=colours[type];
        p.ariaLabel=n.id+(out?' output ':' input ')+type;
        p.disabled=!edit;
        card.append(p);
      };
      if (n.input) port(false);
      port(true);
      board.append(card);
      cards.set(n.id,card);
    });
    describe();
    inspect();
    wires();
    if (refreshTaps) batch();
  }
  draw();
  requestAnimationFrame(()=>{
    const target=cards.get(selected)!;
    viewport.scrollLeft=target.offsetLeft-(viewport.clientWidth-target.offsetWidth)/2;
    viewport.scrollTop=target.offsetTop-(viewport.clientHeight-target.offsetHeight)/2;
  });
  return ()=>{version++;clearTimeout(timer);observer.disconnect();};
}
