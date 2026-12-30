if (recipe.family == GRAINS_FAMILY) {
      recipe.transportMS = inBasis(local.basis, cover.deposits.flow.xyz);
      recipe.shoreGrade = shoreGrade(cover.deposits.shoreM, climate.w);
    }
