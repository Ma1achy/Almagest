import { library, type Device } from '../engine/camera/graph/observe';
import { stockOptions, type FilmId } from '../engine/film/device';
import { PHYSICAL_CAMERA_PRESETS } from '../engine/camera/optics';
import { SURVEY_PRESETS } from '../makers/galaxy/spectrum/spectra';
import type { SurveyPresetId, ViewSurveyModeId } from '../makers/galaxy/types';

import { surveys } from '../engine/camera/graph/link';

export const films: Record<string,string> = {
  ...stockOptions,
  'AE-1 · CineStill · 2383 print (estimated)':'cinestill_print',
  'AE-1 · T-ring 1000 mm f/10 · Portra 400':'prime1000', 'Canon AE-1 · FD 50 mm · Portra 400':'portra',
  'AE-1 · Ektar · NCPS chart scan (estimated)':'ektar_lab',
  'AE-1 · Turquoise · guide scan (estimated)':'turquoise_lab',
  'AE-1 · Purple · guide scan (estimated)':'purple_lab',
  'AE-1 · Metropolis · guide scan (estimated)':'metropolis_lab',
  'AE-1 · Portra 400 · 2011 chart scan (estimated)':'portra_lab',
  'Canon AE-1 · FD 50 mm · Ektar 100':'ektar', 'Canon AE-1 · FD 50 mm · Tri-X 400':'trix',
  'Canon AE-1 · FD 50 mm · CineStill 800T':'cinestill', 'Polaroid SX-70 · 116 mm · ISO 160':'instant',
};

// Include all the former choices without maintaining a second preset catalogue.
export function choices(current:SurveyPresetId, selected:Device):Device[] {
  const devices=[...library];
  devices.push({name:'Custom channels',survey:'custom_bands'},{name:'Custom wavelength',survey:'custom_lambda'});
  for (const p of Object.values(SURVEY_PRESETS)) {
    if (!library.some(d=>'survey' in d && d.survey===p.id && !d.ideal && !d.press))
      devices.push({name:p.label,survey:p.id});
  }
  for (const [view,survey] of Object.entries(surveys)) {
    devices.push({name:'Survey view · '+SURVEY_PRESETS[survey].label,
      survey,view:view as ViewSurveyModeId});
  }
  // Hardware entries with registered channels also use custom_bands
  // internally. Only carry a user-defined filter set between instruments.
  const custom='survey' in selected && !selected.instrument && current.startsWith('custom_');
  for (const {label:name,presetId:instrument} of Object.values(PHYSICAL_CAMERA_PRESETS)) {
    if (instrument==='alexa65') continue;
    const recipes=Object.values(SURVEY_PRESETS).filter(p=>p.camera===instrument);
    const match=recipes.find(p=>p.id===current) ?? recipes.find(p=>p.id===instrument) ?? recipes[0];
    devices.push({name,instrument,survey:custom ? current : match?.id ?? current});
  }
  for (const [name,id] of Object.entries(films))
    if (!devices.some(d=>'film' in d && d.film===id)) devices.push({name,film:id as FilmId});
  return devices;
}
