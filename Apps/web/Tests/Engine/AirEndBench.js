import { EngineBench, noNoise } from './EngineBench.js';
import { openScene, surfaceDepthTexture } from './sceneSurface.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';
import { simulationParams } from '../../Engine/SimulationParams.js';
import { SOLVER_IDS } from '../../Engine/Solvers.js';
import { defaultSettings } from '../../../../Shared/Domain/Entities/Settings.js';

export async function metresToTheEndOfTheAir({ gridSize, surfaceMetresByRow, surfaceMetresByColumn }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, noNoise(bench.device), gridSize);
  bench.setParams(simulationParams({
    settings: defaultSettings(SOLVER_IDS), scene: openScene(gridSize), gridSize, cellCount: field.cellCount, canvasAspect: gridSize[0] / gridSize[1],
    elapsedSeconds: 0, driftedMetres: 0, frameIndex: 0, stepSeconds: 0, secondsSinceLight: 0,
  }));
  const sceneDepth = surfaceDepthTexture(bench.device, { surfaceMetresByRow, surfaceMetresByColumn });
  bench.submit((pass) => field.buildSolids(pass, sceneDepth));
  const airEnds = await bench.readVectors(field.airEnd);
  field.destroy();
  bench.close();
  return airEnds.map(([metres]) => metres);
}
