fn alongSurfaces(cell: vec3i, airVelocity: vec3f) -> vec3f {
  let ahead = vec3i(sign(airVelocity));
  let isBlocked = vec3<bool>(
    isSolid(clampedToGrid(cell + vec3i(ahead.x, 0, 0))),
    isSolid(clampedToGrid(cell + vec3i(0, ahead.y, 0))),
    isSolid(clampedToGrid(cell + vec3i(0, 0, ahead.z))));
  return select(airVelocity, vec3f(0.0), isBlocked);
}
