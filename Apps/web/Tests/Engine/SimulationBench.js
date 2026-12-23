import { EngineBench, noNoise, roughFlowNoise } from './EngineBench.js';
import { FOG_REACH_METRES } from './gridMeasurements.mjs';
import { halfFloatBits } from '../../Engine/Gpu/gpuResources.js';
import { FogSimulation } from '../../Engine/FogSimulation.js';
import { FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';
import { simulationParams } from '../../Engine/SimulationParams.js';
import { solverClass, SOLVER_IDS } from '../../Engine/Solvers.js';
import { SceneDescription } from '../../../../Shared/Domain/Entities/SceneDescription.js';
import { defaultSettings } from '../../../../Shared/Domain/Entities/Settings.js';
import { QUALITY_PRESETS } from '../../../../Shared/Domain/Entities/QualityPreset.js';
import { FrameTime } from '../../../../Shared/Domain/Entities/FrameTime.js';

const NEAREST_DEPTH_METRES = 1;
const FARTHEST_DEPTH_METRES = 1000;
const CAMERA_FAR_ABOVE_THE_GROUND_METRES = 1000;
const DEPTH_CODE_BYTES = 2;
const EVEN_FOG = { quality: 'low', clumps: 0, heightFalloff: 1e6 };

export async function simulatedFog({
  solverId, gridSize, settings = {}, surfaceMetresByRow, surfaceMetresByColumn, cameraHeightMetres = CAMERA_FAR_ABOVE_THE_GROUND_METRES,
  wallFromColumn = Infinity, hasFlowNoise = false, script,
}) {
  const simulationRun = await SimulationRun.start({
    solverId, gridSize, settings: { ...defaultSettings(SOLVER_IDS), ...EVEN_FOG, ...settings }, surface: surfaceOf({ surfaceMetresByRow, surfaceMetresByColumn }),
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
  #sceneDepth;
  #scene;
  #settings;
  #gridSize;
  #elapsedSeconds = 0;
  #driftedMetres = 0;
  #frameIndex = 0;

  constructor({ bench, simulation, sceneDepth, scene, settings, gridSize }) {
    this.#bench = bench;
    this.#simulation = simulation;
    this.#sceneDepth = sceneDepth;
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
      bench, simulation, sceneDepth: depthTexture(bench.device, surface), scene: openScene(gridSize, cameraHeightMetres), settings, gridSize,
    });
    simulationRun.#writeParams(new FrameTime(0), {});
    simulation.prepare(simulationRun.#sceneDepth);
    if (wallFromColumn < gridSize[0]) bench.writeSolids(simulation.field.solids, ([x]) => x >= wallFromColumn);
    return simulationRun;
  }

  resetFog() {
    this.#simulation.resetFog(this.#sceneDepth);
  }

  blow({ seconds, stepsPerSecond, stepCount = Math.round(seconds * stepsPerSecond), windSources, vortices }) {
    const frameTime = new FrameTime(1 / stepsPerSecond);
    for (let step = 0; step < stepCount; step++) {
      this.#elapsedSeconds += frameTime.simulationSeconds;
      this.#driftedMetres += this.#settings.drift * frameTime.simulationSeconds;
      this.#frameIndex++;
      this.#simulation.advance(frameTime.simulationSeconds);
      this.#writeParams(frameTime, { windSources, vortices });
      this.#bench.submit((pass) => this.#simulation.encodeStep(pass, this.#sceneDepth, this.#frameIndex));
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

function openScene([width, height], cameraHeightMetres) {
  return {
    description: new SceneDescription({
      id: 'open', width, height, fovYDegrees: 60, depthNearMetres: NEAREST_DEPTH_METRES, depthFarMetres: FARTHEST_DEPTH_METRES,
      groundNormal: [0, 1, 0], groundOffsetMetres: cameraHeightMetres, sunDirection: [0, 1, 0],
    }),
    measurements: { fogReachMetres: FOG_REACH_METRES, sunColor: [1, 1, 1], skyColor: [1, 1, 1], groundColor: [1, 1, 1] },
  };
}

function surfaceOf({ surfaceMetresByRow, surfaceMetresByColumn }) {
  if (surfaceMetresByColumn) return { size: [surfaceMetresByColumn.length, 1], metres: surfaceMetresByColumn };
  if (surfaceMetresByRow) return { size: [1, surfaceMetresByRow.length], metres: surfaceMetresByRow };
  return { size: [1, 1], metres: [FARTHEST_DEPTH_METRES] };
}

function depthTexture(device, { size, metres }) {
  const depthCodes = metres.map((surfaceMetres) => Math.log(surfaceMetres / NEAREST_DEPTH_METRES) / Math.log(FARTHEST_DEPTH_METRES / NEAREST_DEPTH_METRES));
  const sceneDepth = device.createTexture({ label: 'surface', size, format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: sceneDepth }, Uint16Array.from(depthCodes, halfFloatBits), { bytesPerRow: size[0] * DEPTH_CODE_BYTES }, size);
  return sceneDepth;
}
