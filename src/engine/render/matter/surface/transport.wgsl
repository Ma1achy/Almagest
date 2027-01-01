recipe.transportMS = select(vec3f(0.0), inBasis(local.basis, cover.deposits.flow.xyz), recipe.family == GRAINS_FAMILY);
    recipe.shoreGrade = select(0.0, shoreGrade(cover.deposits.shoreM, climate.w), recipe.family == GRAINS_FAMILY);
