if (channel == GREY_LIGHT) { s.moreGrey += rec709_luma(flux) * response; }
  if (channel == GREY_MATERIAL) { s.moreGrey += flux * matter_sun(greyCard(s.shape), sun, width, s.eye); }
