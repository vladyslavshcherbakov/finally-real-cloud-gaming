fn isSolid(cell: vec3i) -> bool {
  return textureLoad(solids, cell, 0).r > 0.5;
}
