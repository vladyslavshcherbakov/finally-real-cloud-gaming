import { EngineBench, noNoise, roughFlowNoise } from './EngineBench.js';
import { openScene, surfaceDepthTexture } from './sceneSurface.js';
import { FogSimulation } from '../../Engine/FogSimulation.js';
import { FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';
import { simulationParams } from '../../Engine/SimulationParams.js';
import { solverClass, SOLVER_IDS } from '../../Engine/Solvers.js';
import { defaultSettings } from '../../../../Shared/Domain/Entities/Settings.js';
import { QUALITY_PRESETS } from '../../../../Shared/Domain/Entities/QualityPreset.js';
import { FrameTime } from '../../../../Shared/Domain/Entities/FrameTime.js';

const EVEN_FOG = { quality: 'low', clumps: 0, heightFalloff: 1e6 };

export async function simulatedFog({
  solverId, gridSize, settings = {}, surfaceMetresByRow, surfaceMetresByColumn, cameraHeightMetres,
  wallFromColumn = Infinity, hasFlowNoise = false, script,
}) {
  const simulationRun = await SimulationRun.start({
    solverId, gridSize, settings: { ...defaultSettings(SOLVER_IDS), ...EVEN_FOG, ...settings }, surface: { surfaceMetresByRow, surfaceMetresByColumn },
    cameraHeightMetres, wallFromColumn, hasFlowNoise,
  });
  for (const part of script) {
    if (part.resetsFog) simulationRun.resetFog();
    else simulationRun.blow(part);
  }
  return simulationRun.finish();
}

class SimulationRun {
  #bench;
  #simulation;
  #scene;
  #settings;
  #gridSize;
  #elapsedSeconds = 0;
  #driftedMetres = 0;
  #frameIndex = 0;

  constructor({ bench, simulation, scene, settings, gridSize }) {
    this.#bench = bench;
    this.#simulation = simulation;
    this.#scene = scene;
    this.#settings = settings;
    this.#gridSize = gridSize;
  }

  static async start({ solverId, gridSize, settings, surface, cameraHeightMetres, wallFromColumn, hasFlowNoise }) {
    const Solver = solverClass(solverId);
    const bench = await EngineBench.open([...FOG_FIELD_KERNELS, ...Solver.kernels]);
    const noise = hasFlowNoise ? roughFlowNoise(bench) : noNoise(bench.device);
    const simulation = new FogSimulation({ device: bench.device, kernels: bench.kernels, noise, gridSize, Solver, quality: QUALITY_PRESETS[settings.quality] });
    const simulationRun = new SimulationRun({
      bench, simulation, scene: openScene(gridSize, { cameraHeightMetres }), settings, gridSize,
    });
    simulationRun.#writeParams(new FrameTime(0), {});
    simulation.prepare(surfaceDepthTexture(bench.device, surface));
    if (wallFromColumn < gridSize[0]) bench.writeSolids(simulation.field.solids, ([x]) => x >= wallFromColumn);
    return simulationRun;
  }

  resetFog() {
    this.#simulation.resetFog();
  }

  blow({ seconds, stepsPerSecond, stepCount = Math.round(seconds * stepsPerSecond), windSources, vortices }) {
    const frameTime = new FrameTime(1 / stepsPerSecond);
    for (let step = 0; step < stepCount; step++) {
      this.#elapsedSeconds += frameTime.simulationSeconds;
      this.#driftedMetres += this.#settings.drift * frameTime.simulationSeconds;
      this.#frameIndex++;
      this.#simulation.advance(frameTime.simulationSeconds);
      this.#writeParams(frameTime, { windSources, vortices });
      this.#bench.submit((pass) => this.#simulation.encodeStep(pass, this.#frameIndex));
    }
  }

  async finish() {
    const { field } = this.#simulation;
    const velocities = (await this.#bench.readVectors(field.velocity)).map(([x, y, z]) => [x, y, z]);
    const densities = (await this.#bench.readVectors(field.fog)).map(([density]) => density);
    const opticalDepthsToSun = (await this.#bench.readVectors(field.light)).map(([opticalDepth]) => opticalDepth);
    this.#simulation.destroy();
    this.#bench.close();
    return { velocities, densities, opticalDepthsToSun };
  }

  #writeParams(frameTime, wind) {
    const { field, solver, secondsSinceLight } = this.#simulation;
    this.#bench.setParams({
      ...simulationParams({
        settings: this.#settings, scene: this.#scene, gridSize: field.size, cellCount: field.cellCount, canvasAspect: field.size[0] / field.size[1],
        elapsedSeconds: this.#elapsedSeconds, driftedMetres: this.#driftedMetres,
        frameIndex: this.#frameIndex, stepSeconds: frameTime.simulationSeconds, secondsSinceLight,
      }),
      ...solver.solverParams(frameTime),
    });
    this.#bench.setWind(wind);
  }
}
