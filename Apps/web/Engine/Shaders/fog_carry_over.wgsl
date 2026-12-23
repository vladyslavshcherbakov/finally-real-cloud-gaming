//#include base_fog

const CELLS_FROM_KEPT_FOG_TO_BASE_FOG = 4.0;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let centre = cellCentre(cellId);
  let previousUv = previousCanvasUv(centre.xy / gridSize().xy);
  let previousUvw = vec3f(previousUv, centre.z / gridSize().z);
  let previousFogHere = textureSampleLevel(previousFog, clampSampler, previousUvw, 0.0);
  let previousFlowHere = textureSampleLevel(previousFlow, clampSampler, previousUvw, 0.0);
  let keptShare = shareSeenBefore(previousUv);
  let detailScale = cellsPerPreviousCell() * keptShare;
  textureStore(fogOut, cellId, vec4f(mix(baseFogDensity(centre), previousFogHere.r, keptShare), previousFogHere.yzw * detailScale));
  textureStore(flowOut, cellId, vec4f(previousFlowHere.xyz * detailScale, previousFlowHere.w * keptShare));
}

fn previousPhotoScale() -> vec2f { return vec2f(params.previousPhotoScaleU, params.previousPhotoScaleV); }

fn previousGridSize() -> vec3f { return vec3f(textureDimensions(previousFog)); }

fn previousCanvasUv(canvasUv: vec2f) -> vec2f {
  return (photoUv(canvasUv) - vec2f(params.previousPhotoOffsetU, params.previousPhotoOffsetV)) / previousPhotoScale();
}

fn shareSeenBefore(previousUv: vec2f) -> f32 {
  let beyondTheEdge = max(max(-previousUv, previousUv - 1.0), vec2f(0.0)) * previousGridSize().xy;
  return clamp(1.0 - max(beyondTheEdge.x, beyondTheEdge.y) / CELLS_FROM_KEPT_FOG_TO_BASE_FOG, 0.0, 1.0);
}

fn cellsPerPreviousCell() -> vec3f {
  return gridSize() / previousGridSize() * vec3f(previousPhotoScale() / vec2f(params.photoScaleU, params.photoScaleV), 1.0);
}
