const COLUMNS_FROM_THE_MIDDLE_TO_THE_EDGE_OF_A_WINDOW = 2;
const COLUMNS_IN_A_WINDOW = 25;
const FARTHER_THAN_ANY_SURFACE_METRES = 65000.0;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) column: vec3u) {
  if (any(column.xy >= vec2u(gridSize().xy))) { return; }
  textureStore(airEndOut, vec3u(column.xy, 0u), vec4f(surfaceBehindThinThingsMetres(vec2i(column.xy)), 0.0, 0.0, 0.0));
}

fn surfaceBehindThinThingsMetres(column: vec2i) -> f32 {
  var surfaceMetres = FARTHER_THAN_ANY_SURFACE_METRES;
  for (var i = 0; i < COLUMNS_IN_A_WINDOW; i++) {
    let windowMiddle = column + offsetInWindow(i);
    if (!isInsideGrid(vec3i(windowMiddle, 0))) { continue; }
    surfaceMetres = min(surfaceMetres, farthestSurfaceInWindowMetres(windowMiddle));
  }
  return surfaceMetres;
}

fn farthestSurfaceInWindowMetres(windowMiddle: vec2i) -> f32 {
  var farthestMetres = 0.0;
  for (var i = 0; i < COLUMNS_IN_A_WINDOW; i++) {
    let column = clampedToGrid(vec3i(windowMiddle + offsetInWindow(i), 0));
    farthestMetres = max(farthestMetres, textureLoad(columnSurface, column, 0).r);
  }
  return farthestMetres;
}

fn offsetInWindow(i: i32) -> vec2i {
  let columnsAcross = 2 * COLUMNS_FROM_THE_MIDDLE_TO_THE_EDGE_OF_A_WINDOW + 1;
  return vec2i(i % columnsAcross, i / columnsAcross) - COLUMNS_FROM_THE_MIDDLE_TO_THE_EDGE_OF_A_WINDOW;
}
