fn isSolid(cell: vec3i) -> bool {
  return textureLoad(solids, cell, 0).r > 0.5;
}

fn isWall(cell: vec3i) -> bool {
  return isSolid(cell) && isSolid(clampedToGrid(cell - vec3i(0, 0, 1)));
}
