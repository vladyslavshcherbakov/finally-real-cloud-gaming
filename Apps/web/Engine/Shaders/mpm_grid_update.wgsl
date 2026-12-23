//#include mpm_particle
//#include solid_cells
//#include along_surfaces

const SMALLEST_NODE_MASS = 0.05;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let cell = vec3i(cellId);
  let firstSum = cellIndex(cell) * 4u;
  let momentum = vec3f(f32(gridSums[firstSum]), f32(gridSums[firstSum + 1u]), f32(gridSums[firstSum + 2u])) / FIXED_POINT_SCALE;
  let mass = f32(gridSums[firstSum + 3u]) / FIXED_POINT_SCALE;
  gridSums[firstSum] = 0; gridSums[firstSum + 1u] = 0; gridSums[firstSum + 2u] = 0; gridSums[firstSum + 3u] = 0;
  textureStore(velocityOut, cellId, vec4f(nodeVelocity(cell, momentum, mass), mass));
}

fn nodeVelocity(cell: vec3i, momentum: vec3f, mass: f32) -> vec3f {
  if (isSolid(cell)) { return vec3f(0.0); }
  let velocityBefore = select(textureLoad(previousVelocity, cell, 0).xyz, momentum / max(mass, SMALLEST_NODE_MASS), mass > SMALLEST_NODE_MASS);
  return alongSurfaces(cell, velocityBefore + textureLoad(acceleration, cell, 0).xyz * stepSeconds());
}
