export const FOG_REACH_METRES = 350;

export function sliceDepthMetres([, , depth], slice) {
  return FOG_REACH_METRES ** (slice / depth);
}

export function cellAt([width, height], [x, y, z]) {
  return x + width * (y + height * z);
}

export function cellsOfARow(gridSize, { row = gridSize[1] / 2, fromColumn, columnCount }) {
  const depth = gridSize[2];
  return Array.from({ length: columnCount * depth }, (_, i) => cellAt(gridSize, [fromColumn + (i % columnCount), row, Math.floor(i / columnCount)]));
}

export function airEnergy(velocities) {
  return velocities.reduce((sum, [x, y, z]) => sum + x * x + y * y + z * z, 0);
}

export function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
