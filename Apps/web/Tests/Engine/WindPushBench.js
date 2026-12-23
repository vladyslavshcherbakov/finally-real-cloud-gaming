import { EngineBench, gridParams, noNoise, cellPosition } from './EngineBench.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';
import { WindSource } from '../../../../Shared/Domain/Entities/WindSource.js';

const WIND_AT_FULL_REACH = [1, 1, 1, 0];

export async function pushesOfATap({ gridSize, tapCell, radius }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, noNoise(bench.device), gridSize);
  bench.setParams({ ...gridParams(gridSize), stepSeconds: 1 / 60 });
  const tap = new WindSource({
    u: tapCell[0] / gridSize[0], v: tapCell[1] / gridSize[1], velocityU: 0, velocityV: 0, radius, strength: 1, outwardStrength: 1,
  });
  bench.setWind({ windSources: [tap] });
  bench.writeVectors(field.windReach, () => WIND_AT_FULL_REACH);
  bench.submit((pass) => field.computeAcceleration(pass, field.velocity));
  const accelerations = await bench.readVectors(field.acceleration);
  field.destroy();
  bench.close();
  return accelerations.map(([pushX, pushY], cell) => {
    const [x, y] = cellPosition(cell, { width: gridSize[0], height: gridSize[1] });
    return { cellsFromTheTap: [x + 0.5 - tapCell[0], y + 0.5 - tapCell[1]], push: [pushX, pushY] };
  });
}
