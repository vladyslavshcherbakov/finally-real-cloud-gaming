const UNDERGROUND_METRES = -0.3;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) column: vec3u) {
  if (any(column.xy >= vec2u(gridSize().xy))) { return; }
  let airEndMetres = textureLoad(airEnd, vec3u(column.xy, 0u), 0).r;
  for (var slice = 0u; slice < u32(params.gridDepth); slice++) {
    let cell = vec3u(column.xy, slice);
    textureStore(solidsOut, cell, vec4f(select(0.0, 1.0, isInsideASolid(cell, airEndMetres)), 0.0, 0.0, 1.0));
  }
}

fn isInsideASolid(cell: vec3u, airEndMetres: f32) -> bool {
  let isSky = airEndMetres >= skyDepthMetres() * 0.99;
  let isBehindTheSurface = !isSky && sliceDepthMetres(f32(cell.z)) >= airEndMetres;
  let isWithinTheThickness = sliceDepthMetres(f32(cell.z) - 1.0) < airEndMetres * (1.0 + params.solidThicknessFactor);
  let isUnderground = heightAboveGround(viewPosition(cellCentre(cell))) < UNDERGROUND_METRES;
  return isBehindTheSurface && (isWithinTheThickness || isUnderground);
}
