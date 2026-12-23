fn isHidden(cell: vec3i) -> bool {
  return textureLoad(windReach, cell, 0).b < 0.5;
}

fn seenNextTo(hiddenCell: vec3i, values: texture_3d<f32>) -> vec4f {
  let cellInFront = clampedToGrid(hiddenCell - vec3i(0, 0, 1));
  if (!isHidden(cellInFront)) { return textureLoad(values, cellInFront, 0); }
  var sum = vec4f(0.0);
  var seenCells = 0.0;
  for (var i = 0; i < 9; i++) {
    let cellBeside = clampedToGrid(hiddenCell + vec3i(i % 3 - 1, i / 3 - 1, 0));
    if (isHidden(cellBeside)) { continue; }
    sum += textureLoad(values, cellBeside, 0);
    seenCells += 1.0;
  }
  if (seenCells == 0.0) { return textureLoad(values, cellInFront, 0); }
  return sum / seenCells;
}
