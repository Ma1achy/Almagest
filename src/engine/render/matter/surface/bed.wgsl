if (recipe.family == CRYSTAL_FAMILY || recipe.family == LAYERED_FAMILY) {
        recipe.rough = mix_rough(recipe.rough, bed.z / bed.w, bed.x);
        if (recipe.family == CRYSTAL_FAMILY && bed.y > 0.0) {
          let spread = repeatLayer(recipe, 0u).sizeSpread;
          let sizeM = recipe.piece.x;
          let grainM = clamp(bed.y / bed.w, sizeM * (1.0 - spread), sizeM * (1.0 + spread));
          recipe.piece.x = mix(sizeM, grainM, bed.x);
        }
      }
