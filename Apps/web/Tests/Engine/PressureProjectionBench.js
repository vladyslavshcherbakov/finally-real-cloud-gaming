import { EngineBench, gridParams, seededRandom, cellPosition, NEAR_SLICE_METRES, FAR_SLICE_METRES, TAN_HALF_FOV_X } from './EngineBench.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';

const NEAREST_FLOW_DEPTH_METRES = 15;

export async function projectedAir({ gridSize, solidShare, seed, projections, largestStartSpeed }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, null, gridSize);
  bench.setParams(gridParams(gridSize));
  const random = seededRandom(seed);
  const solidMask = Array.from({ length: field.cellCount }, () => random() < solidShare);
  bench.writeSolids(field.solids, (_, cell) => solidMask[cell]);
  bench.writeVectors(field.velocities[0], () => [...randomVelocity(largestStartSpeed, random), 0]);
  const energyAtStart = airEnergy(await bench.readVectors(field.velocities[0]), solidMask, gridSize);
  bench.submit((pass) => field.pressureSolver.buildLevelSolids(pass, field.solids));
  let currentIndex = 0;
  for (let projection = 0; projection < projections; projection++) {
    bench.submit((pass) => field.makeDivergenceFree(pass, field.velocities[currentIndex], field.velocities[1 - currentIndex]));
    currentIndex = 1 - currentIndex;
  }
  field.velocity = field.velocities[currentIndex];
  const encoder = bench.device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  field.diagnostics.measure(pass, field, null);
  pass.end();
  field.diagnostics.copyForReading(encoder);
  bench.device.queue.submit([encoder.finish()]);
  const reading = await field.diagnostics.read();
  const energyAfter = airEnergy(await bench.readVectors(field.velocity), solidMask, gridSize);
  field.destroy();
  bench.close();
  return {
    solidCells: solidMask.filter(Boolean).length,
    energyAtStart,
    energyAfter,
    nonFiniteCells: reading.brokenVelocityCells + reading.brokenPressureCells,
  };
}

export async function projectedGust({ gridSize, velocity }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, null, gridSize);
  bench.setParams(gridParams(gridSize));
  bench.writeVectors(field.velocities[0], () => [...velocity, 0]);
  bench.submit((pass) => {
    field.pressureSolver.buildLevelSolids(pass, field.solids);
    field.makeDivergenceFree(pass, field.velocities[0], field.velocities[1]);
  });
  const velocities = await bench.readVectors(field.velocities[1]);
  field.destroy();
  bench.close();
  return velocities;
}

function randomVelocity(largestSpeed, random) {
  return [0, 1, 2].map(() => (random() * 2 - 1) * largestSpeed / Math.sqrt(3));
}

function airEnergy(velocities, solidMask, [width, height, depth]) {
  const cellSizePerDepthMetre = [2 * TAN_HALF_FOV_X / width, 2 * ((TAN_HALF_FOV_X * height) / width) / height, Math.log(FAR_SLICE_METRES / NEAR_SLICE_METRES) / depth];
  const axisWeights = cellSizePerDepthMetre.map((size) => (size / cellSizePerDepthMetre[0]) ** 2);
  let energy = 0;
  velocities.forEach((velocity, cell) => {
    if (solidMask[cell]) return;
    const [, , slice] = cellPosition(cell, { width, height });
    const sliceMetres = NEAR_SLICE_METRES * Math.exp(Math.log(FAR_SLICE_METRES / NEAR_SLICE_METRES) * (slice + 0.5) / depth);
    const relativeFlowDepth = Math.max(sliceMetres, NEAREST_FLOW_DEPTH_METRES) / FAR_SLICE_METRES;
    for (let axis = 0; axis < 3; axis++) energy += relativeFlowDepth ** 5 * axisWeights[axis] * velocity[axis] ** 2;
  });
  return energy;
}
