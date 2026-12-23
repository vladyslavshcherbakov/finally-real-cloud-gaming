fn extinctionPerBaseFog(canvasUv: vec2f, surfaceMetres: f32) -> f32 {
  let sliceThatEndsAtTheSurface = sliceAtDepth(fogMetresInFrontOf(surfaceMetres)) - 0.5;
  let openingPerMeanBaseFog = textureSampleLevel(openingFog, clampSampler, vec3f(canvasUv, sliceThatEndsAtTheSurface / params.gridDepth), 0.0).g;
  return openingPerMeanBaseFog / fogMetresInFrontOf(surfaceMetres);
}
