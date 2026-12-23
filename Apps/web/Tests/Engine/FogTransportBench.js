import { EngineBench, evenBaseFog, gridParams, noNoise } from './EngineBench.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';

export async function fogAfterOneSecond({ gridSize, airVelocity, slicesOfAir, slicesWithFog, fogCells }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, noNoise(bench.device), gridSize);
  const fogCellNames = new Set(fogCells.map(String));
  bench.writeSolids(field.solids, ([, , slice]) => slice >= slicesOfAir);
  bench.writeVectors(field.velocity, ([, , slice]) => (slice < slicesOfAir ? [...airVelocity, 0] : [0, 0, 0, 0]));
  bench.writeVectors(field.windReach, ([, , slice]) => [1, 1, slice < slicesWithFog ? 1 : 0, 1]);
  bench.writeVectors(field.fog, (position) => [fogCellNames.has(String(position)) ? 1 : 0, 0, 0, 0]);
  bench.setParams({ ...gridParams(gridSize), ...evenBaseFog(1), stepSeconds: 1, elapsedSeconds: 1, detailFlowPeriodSeconds: 10 });
  bench.submit((pass) => field.transportFog(pass));
  const fog = await bench.readVectors(field.fog);
  field.destroy();
  bench.close();
  return fog.map(([density]) => density);
}
