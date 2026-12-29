import parts from '../parts/imax.json';

export const cineSeconds = parts.body.angle / (360 * parts.body.fps);
const stocks = {
  imax_500t:['Vision3 500T','vision3_500t_remjet'],
  imax_250d:['Vision3 250D','vision3_250d_remjet'],
  imax_50d:['Vision3 50D','vision3_50d_remjet'],
  imax_doublex:['Double-X','double_x_5222'],
} as const;
type Stock = keyof typeof stocks;
type Lens = keyof typeof parts.lenses;
export type ImaxId = `${Stock}_${Lens}`;
export const imaxFilms = (Object.keys(stocks) as Stock[]).map(stock=>({
  name:'IMAX 15/70 ('+stocks[stock][0]+')', film:`${stock}_50` as const,
}));
export const lensChoices = Object.fromEntries(Object.entries(parts.lenses).map(([mm,[f]])=>
  [mm+' mm · ƒ/'+f,mm]));

export const imaxHardware = [parts.body,...Object.entries(parts.lenses).map(([mm,fRange])=>({
  id:'imax'+mm, kind:'optics', impl:'pupil_optics', version:1,
  in:'SpectralRadiance', out:'FocalPlaneIrradiance', source:parts.lensSource,
  params:{focalMm:Number(mm),fRange,blades:5,transmission:.85,mechanicalEv:.7,
    lateralUm:4,focusShiftUm:[-18,0,22],aberrationUm:7,reflectance:.006},
}))];
export const imaxDocuments = Object.entries(stocks).flatMap(([stock,[,medium]])=>
  Object.keys(parts.lenses).map(mm=>({
    id:stock+'_'+mm, version:1, stages:[
      {kind:'optics',part:'imax'+mm}, {kind:'exposure',part:parts.body.id},
      {kind:'medium',part:medium}, {kind:'processing',part:'scan'}, {kind:'display',part:'srgb'},
    ],
  })));
