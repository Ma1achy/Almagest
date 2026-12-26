// Hardware-only library entries lack a survey recipe. Supply representative
// registered channels as the picker would when switching instruments.
export const hardware={
  // Same visible broad-band proxies as the ideal photopic camera.
  human_eye:['hst.acs.f625w','hst.acs.f555w','hst.acs.f475w'],
  amateur_cmos:['sdss.i','sdss.r','sdss.g'],
  ukirt_wfcam:['ukidss.k','ukidss.h','ukidss.j'],
  euclid_nisp_p:['euclid.nisp.h','euclid.nisp.j','euclid.nisp.y'],
  spitzer_mips24:['spitzer.mips.24','spitzer.mips.24','spitzer.mips.24'],
  herschel_spire_phot:['herschel.spire.plw','herschel.spire.pmw','herschel.spire.psw'],
} satisfies Record<string,[string,string,string]>;
