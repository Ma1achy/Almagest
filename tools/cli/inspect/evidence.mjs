import { readFileSync, writeFileSync } from 'node:fs';
import { pictures } from './compare.mjs';
import { save } from '../artifacts.mjs';
import { usage } from '../../../src/ui/verbs.mjs';

export function fieldPicture(result) {
  return pictures(({pngBytes})=>{
    const {fields:[field],rows,shape:[,height,width],measures,units}=result;
    const {least,most}=measures[field];
    if (least===null) usage('No finite samples for a picture');
    const rgb=new Uint8ClampedArray(3*rows.length);
    rows.forEach(([v],i)=>{
      if (!Number.isFinite(v)) rgb.set([255,0,255],3*i);
      else rgb.fill(most===least?128:255*(v-least)/(most-least),3*i,3*i+3);
    });
    const scale=most===least?'Grey at '+most:'Black '+least+' to white '+most;
    return {bytes:pngBytes(width,height,rgb),legend:field+' ('+units[field]+'). '+scale+'. Magenta is not finite.'};
  });
}

export function describePixels(image,previous,regions,{linear,LUMA},view) {
  const {data,width,height}=image;
  if (previous && (previous.width!==width || previous.height!==height)) usage('Use a previous picture of the same size');
  const {columns,rows,samples}=regions;
  const white=LUMA.reduce((sum,weight)=>sum+weight,0)*linear[255];
  const invalidLight=['invalid','exposure','stops'].includes(view);
  const cells=samples.map(({thing,level})=>({thing,level,pixels:0,black:0,burnt:0,changed:0,rgb:[0,0,0],light:0}));
  const events=new Map(), byThing=new Map();
  function count(label,x,y) {
    const mark=events.get(label) ?? {label,x,y,count:0};
    mark.count++;
    events.set(label,mark);
  }
  const at=(x,y)=>Math.floor(x*columns/width)+columns*Math.floor(y*rows/height);
  let strongest=0,edge;
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i=4*(y*width+x), cell=cells[at(x,y)];
    const name=cell.thing ?? 'unidentified';
    const group=byThing.get(name) ?? {name,pixels:0};
    group.pixels++;
    byThing.set(name,group);
    cell.pixels++;
    let black=true,burnt=false,changed=false,flat=x>0 && y>0,delta=0;
    for (let k=0;k<3;k++) {
      const v=data[i+k];
      cell.rgb[k]+=v;
      cell.light+=LUMA[k]*linear[v];
      black &&= v===0;
      burnt ||= v===255;
      changed ||= !!previous && previous.data[i+k]!==v;
      flat &&= data[i+k-4]===v && data[i+k-4*width]===v;
      if (x && cells[at(x-1,y)].thing===cell.thing) delta=Math.max(delta,Math.abs(v-data[i+k-4]));
      if (y && cells[at(x,y-1)].thing===cell.thing) delta=Math.max(delta,Math.abs(v-data[i+k-4*width]));
    }
    if (delta>strongest) { strongest=delta; edge={label:'Strongest edge without a sampled object change',x,y,delta}; }
    if (invalidLight && data[i]===255 && data[i+1]===0 && data[i+2]===255) {
      cell.nonFinite=(cell.nonFinite ?? 0)+1;
      count('Non-finite light',x,y);
    }
    if (flat) count('Flat against left and above',x,y);
    if (black) { cell.black++; count('Black',x,y); }
    if (burnt) { cell.burnt++; count('At least one channel at maximum',x,y); }
    if (changed) { cell.changed++; count('Changed since previous picture',x,y); }
  }
  for (const cell of cells) {
    cell.rgb=cell.rgb.map(x=>x/cell.pixels);
    cell.stops=cell.light>0?Math.log2(cell.light/(cell.pixels*white)):null;
    delete cell.light;
    if (!previous) delete cell.changed;
  }
  const marks=[...events.values(),...edge?[edge]:[]].map((mark,i)=>({...mark,number:i+1}));
  const coverage=[...byThing.values()].map(t=>({...t,share:t.pixels/(width*height)}));
  const summary={pixels:width*height,black:cells.reduce((sum,c)=>sum+c.black,0),burnt:cells.reduce((sum,c)=>sum+c.burnt,0),strongest};
  if (invalidLight) summary.nonFinite=events.get('Non-finite light')?.count ?? 0;
  return {summary,columns,rows,cells,coverage,marks,method:'Top left first. A centre ray estimates the object and level of each rectangle. Colour and brightness use all its display pixels. Black has no finite stop.'};
}
function marked(image,marks) {
  const width=640,height=Math.max(1,Math.round(width*image.height/image.width));
  const labels=marks.map(({x,y,number})=>{
    const px=(x+.5)*width/image.width,py=(y+.5)*height/image.height;
    const cx=Math.min(width-11,Math.max(11,px+16)),cy=Math.min(height-11,Math.max(11,py+16*number));
    return '<path stroke="white" d="M'+px+' '+py+'L'+cx+' '+cy+'"/><circle fill="#ffd665" stroke="#16191c" cx="'+cx+'" cy="'+cy+'" r="10"/><text text-anchor="middle" x="'+cx+'" y="'+(cy+5)+'">'+number+'</text>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" font-family="sans-serif" font-size="14"><image width="100%" height="100%" href="data:image/png;base64,'+image.png+'"/>'+labels+'</svg>';
}
export async function describeLook(result,flags,host) {
  const {regions,...view}=result;
  const before=flags.previous;
  if (!regions) usage('Object samples not in yet in this build');
  return pictures(tools=>{
    const image=tools.read(view.out);
    const {summary,...description}=describePixels(image,before && tools.read(before),regions,tools,view.view);
    const png=readFileSync(view.out).toString('base64');
    const annotated=save(marked({...image,png},description.marks),'svg',undefined,[image.height,image.width],host.register);
    const findings=[];
    if (view.numbers?.nonFinite!==undefined) summary.nonFinite=view.numbers.nonFinite;
    else description.nonFinite='Raw light not in yet for this view. Use look --view invalid --describe.';
    if (view.view!=='invalid' && (summary.black===summary.pixels || summary.burnt===summary.pixels)) findings.push({severity:'warning',
      text:summary.black?'The entire picture is black.':'Every pixel has a channel at maximum.',value:summary.pixels,next:'look --view exposure'});
    return {...view,description,marks:description.marks,summary,findings,units:{rgb:'sRGB 0–255',stops:'stops relative to display white',share:'fraction',strongest:'display levels'},
      pictures:[{file:view.out,legend:view.colours},{file:annotated.file,legend:description.marks.map(m=>m.number+' '+m.label).join('. ')}]};
  });
}

const escapeText=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function sheet(files,out='sheet.html') {
  const panels=files.flatMap(input=>{
    const result=typeof input==='string' ? input.endsWith('.json') ? JSON.parse(readFileSync(input,'utf8')) : {pictures:[{file:input,legend:input}]} : input;
    if (!result.pictures?.length) usage('Save a look or a PNG dump answer to include its legend');
    return result.pictures.map(({file,legend})=>{
      const type=file.endsWith('.svg')?'svg+xml':'png';
      const picture=readFileSync(file).toString('base64');
      const line=result.findings?.[0]?.text ?? (result.findings?'No faults reported.':'No checks supplied.');
      return '<figure><img src="data:image/'+type+';base64,'+picture+'"><figcaption><strong>'+escapeText(legend)+'</strong><p>'+escapeText(line)+'</p>'+
        escapeText(Object.entries(result.summary ?? {}).map(([k,v])=>k+' '+v+' '+(result.units?.[k] ?? '')).join(' · '))+'</figcaption></figure>';
    });
  });
  const html='<!doctype html><meta charset="utf-8"><title>Almagest</title><style>body{font:14px system-ui;background:#f6f5ef;color:#17212d}main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1em}figure{margin:0;padding:1em;background:white;break-inside:avoid}img{width:100%;max-height:32vh;object-fit:contain}figcaption{margin-top:1em;overflow-wrap:anywhere}@media print{@page{size:landscape}}</style><main>'+panels.join('')+'</main>';
  writeFileSync(out,html);
  return {out,summary:{panels:panels.length},pictures:[{file:out,legend:'Pictures with measurements and findings'}]};
}
