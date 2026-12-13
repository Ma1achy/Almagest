// One render per instrument record, matched to the reference products in
// audit.py: band order, product pixel scale, depth and sky position.
// Blank pointings sit well outside the procedural disc so the frame holds
// only the foreground stars and the extragalactic deep field.
export const FIELD = 768;
export const jobs = [
  // id, survey preset, camera record, product scale ("/px), exposure s, stack, |b|, ecliptic latitude
  {id:'hst_acs', survey:'hst_acs_bvi', camera:'hst_acs', scale:.05, seconds:1200, stack:4, glat:54, elat:-45},
  {id:'hst_wfc3_uvis', survey:'phangs_hst', camera:'hst_wfc3_uvis', scale:.04, seconds:700, stack:3, glat:60, elat:20},
  {id:'hst_wfc3_ir', survey:'hst_wfc3ir', camera:'hst_wfc3_ir', scale:.04, seconds:900, stack:4, glat:60, elat:20},
  {id:'jwst_nircam', survey:'jwst_nircam_short', camera:'jwst_nircam', scale:.03, seconds:1500, stack:4, glat:-54, elat:-45},
  {id:'jwst_nircam_lw', survey:'jwst_nircam_long', camera:'jwst_nircam_lw', scale:.0629, seconds:1500, stack:4, glat:-60, elat:-17},
  {id:'jwst_miri', survey:'jwst_miri', camera:'jwst_miri', scale:.11, seconds:900, stack:4, glat:40, elat:10},
  {id:'euclid', survey:'euclid_ero', camera:'euclid_vis', scale:.1, seconds:566, stack:4, glat:-54, elat:-45},
  {id:'legacy', survey:'legacy_grz', camera:'decals_decam', scale:.262, glat:-81, elat:-26},
  {id:'des', survey:'des_gri', camera:'decals_decam', scale:.263, glat:-83, elat:-31},
  {id:'ps1', survey:'ps1_gri', camera:'ps1_gpc1', scale:.25, glat:42, elat:-14},
  {id:'sdss', survey:'sdss_gri', camera:'sdss_2p5m', scale:.396, glat:60, elat:40},
  {id:'hsc', survey:'hsc_gri', camera:'subaru_hsc', scale:.168, glat:-60, elat:-17},
  {id:'kids', survey:'kids_gri', camera:'vst_omegacam', scale:.2, glat:-80, elat:-30},
  {id:'vista', survey:'vista_yjks', camera:'vista_vircam', scale:.3414, glat:-54, elat:-45},
  {id:'twomass', survey:'twomass', camera:'twomass_camera', scale:1, glat:45, elat:-14},
  {id:'irac', survey:'spitzer_irac', camera:'spitzer_irac', scale:.75, glat:68, elat:57},
  {id:'wise', survey:'wise', camera:'wise', scale:1.375, glat:42, elat:-14},
  {id:'galex', survey:'galex_uv', camera:'galex_uv', scale:1.5, glat:41, elat:52},
];
