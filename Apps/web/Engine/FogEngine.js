import { FOG_FIELD_KERNELS } from './Field/FogField.js';
import { FogSimulation } from './FogSimulation.js';
import { NoiseTextures, NOISE_KERNELS } from './Field/NoiseTextures.js';
import { ENGINE_PHASES, enginePhaseUpdate } from './EnginePhase.js';
import { EngineStats } from './EngineStats.js';
import { SceneTextures } from './Scene/SceneTextures.js';
import { SOLVERS, solverClass } from './Solvers.js';
import { FramePace } from '../../../Shared/Domain/Entities/FramePace.js';
import { QUALITY_PRESETS, gridSize } from '../../../Shared/Domain/Entities/QualityPreset.js';
import { chooseNextScene } from '../../../Shared/Domain/UseCases/ChooseNextScene.js';
import { simulationParams, previousViewParams } from './SimulationParams.js';

const MOST_FRAMES_IN_FLIGHT = 2;
const NO_TIME = { realSeconds: 0, simulationSeconds: 0 };

export class FogEngine {
  #device;
  #frameTarget;
  #kernels;
  #params;
  #settings;
  #pointerWind;
  #scenes;
  #photoScene = null;
  #assetBaseUrl;
  #random;
  #logger;
  #renderer;
  #timer;
  #clock;
  #diagnosticsLog;
  #noise = null;
  #scene = null;
  #simulation = null;
  #phase = ENGINE_PHASES.starting;
  #elapsedSeconds = 0;
  #driftedMetres = 0;
  #frameIndex = 0;
  #framesInFlight = 0;
  #framePace = new FramePace();
  #windSourceCount = 0;
  #vortexCount = 0;
  #probedUv = null;
  #phaseListeners = new Set();

  constructor({ gpuDevice, frameTarget, renderer, kernels, params, settings, pointerWind, scenes, gpuTimer, clock, diagnosticsLog, assetBaseUrl, random, logger }) {
    this.#device = gpuDevice.device;
    this.#frameTarget = frameTarget;
    this.#kernels = kernels;
    this.#params = params;
    this.#settings = settings;
    this.#pointerWind = pointerWind;
    this.#scenes = scenes;
    this.#assetBaseUrl = assetBaseUrl;
    this.#random = random;
    this.#logger = logger;
    this.#renderer = renderer;
    this.#timer = gpuTimer;
    this.#clock = clock;
    this.#diagnosticsLog = diagnosticsLog;
    settings.subscribe((key) => this.#settingChanged(key));
    this.#device.lost.then((info) => this.#deviceLost(info));
  }

  get phase() {
    return this.#phase;
  }

  get stats() {
    return new EngineStats({
      phase: this.#phase,
      framesPerSecond: this.#framePace.framesPerSecond,
      preset: this.#settings.values.quality,
      gridSize: this.#simulation?.field.size ?? null,
      particleCount: this.#simulation?.solver.particleCount ?? 0,
      gpuMilliseconds: this.#timer?.milliseconds ?? null,
    });
  }

  subscribeToPhase(listener) {
    this.#phaseListeners.add(listener);
    return () => this.#phaseListeners.delete(listener);
  }

  async start() {
    this.#enterPhase(ENGINE_PHASES.compilingShaders);
    await this.#kernels.prepare([...NOISE_KERNELS, ...FOG_FIELD_KERNELS, ...solverClass(this.#settings.values.solver).kernels]);
    this.#enterPhase(ENGINE_PHASES.generatingNoise, 0);
    this.#noise = await NoiseTextures.generate(this.#device, this.#kernels, this.#params,
      (progress) => this.#enterPhase(ENGINE_PHASES.generatingNoise, progress));
    await this.nextSceneRequested();
    this.#kernels.prepare(SOLVERS.flatMap((solver) => solver.kernels));
  }

  async nextSceneRequested() {
    const sceneDescriptions = this.#photoScene === null ? this.#scenes : [...this.#scenes, this.#photoScene.description];
    await this.#showScene(chooseNextScene(sceneDescriptions, this.#scene?.description.id, this.#random));
  }

  async photoSceneChosen(photoScene) {
    const previousPhotoScene = this.#photoScene;
    this.#photoScene = photoScene;
    const isShown = await this.#showScene(photoScene.description);
    if (!isShown) this.#photoScene = previousPhotoScene;
    return isShown;
  }

  async #showScene(description) {
    if (this.#phase === ENGINE_PHASES.loadingScene || this.#phase === ENGINE_PHASES.deviceLost) {
      this.#logger.info(`scene ${description.id} not loaded: engine is ${this.#phase}`);
      return false;
    }
    this.#enterPhase(ENGINE_PHASES.loadingScene);
    this.#logger.info(`loading scene ${description.id}`);
    let loadedScene;
    try {
      loadedScene = description === this.#photoScene?.description
        ? await SceneTextures.fromPhotoScene(this.#device, this.#photoScene)
        : await SceneTextures.load(this.#device, description, this.#assetBaseUrl);
    } catch (loadError) {
      this.#logger.error(`scene ${description.id} not loaded: ${loadError.message}`);
      this.#enterPhase(this.#scene ? ENGINE_PHASES.running : ENGINE_PHASES.sceneUnavailable);
      return false;
    }
    if (this.#phase === ENGINE_PHASES.deviceLost) {
      loadedScene.destroy();
      this.#logger.info(`scene ${description.id} dropped: the device was lost while it loaded`);
      return false;
    }
    this.#scene?.destroy();
    this.#renderer.forgetBindGroups();
    this.#scene = loadedScene;
    this.#logger.info(`scene ${description.id} loaded: fog reaches ${loadedScene.measurements.fogReachMetres.toFixed(0)} m`);
    this.#rebuildGrid(`scene ${description.id} loaded`);
    this.#enterPhase(ENGINE_PHASES.running);
    return true;
  }

  resetFogRequested() {
    if (this.#phase !== ENGINE_PHASES.running) {
      this.#logger.info(`fog not reset: engine is ${this.#phase}`);
      return;
    }
    this.#simulation.resetFog(this.#scene.depthCodes);
    this.#diagnosticsLog.fogWasReset();
    this.#logger.info('fog reset to its base state');
  }

  frameRequested(frameTime) {
    if (this.#phase !== ENGINE_PHASES.running) return;
    this.#framePace.frameRequested(frameTime);
    if (this.#framesInFlight >= MOST_FRAMES_IN_FLIGHT) return;
    this.#drawFrame(this.#framePace.frameDrawn());
  }

  #drawFrame(frameTime) {
    const previousCanvasAspect = this.#canvasAspect;
    if (this.#frameTarget.resizeToDisplaySize()) this.#rebuildGridKeepingTheFog(previousCanvasAspect);
    this.#elapsedSeconds += frameTime.simulationSeconds;
    this.#driftedMetres += this.#settings.values.drift * frameTime.simulationSeconds;
    this.#simulation.advance(frameTime.simulationSeconds);
    this.#diagnosticsLog.advance(frameTime.simulationSeconds);
    this.#frameIndex++;
    this.#writeParams(frameTime);
    this.#encodeFrame();
  }

  #enterPhase(phase, noiseProgress = null) {
    if (phase !== this.#phase) this.#logger.info(`engine phase: ${this.#phase} to ${phase}`);
    this.#phase = phase;
    const phaseUpdate = enginePhaseUpdate(phase, noiseProgress);
    for (const listener of this.#phaseListeners) listener(phaseUpdate);
  }

  #deviceLost(info) {
    this.#logger.error(`GPU device lost (${info.reason}): ${info.message}`);
    this.#enterPhase(ENGINE_PHASES.deviceLost);
  }

  #settingChanged(key) {
    if (this.#phase !== ENGINE_PHASES.running) return;
    const settingsThatRebuild = {
      quality: () => this.#rebuildGrid(`quality set to ${this.#settings.values.quality}`),
      solver: () => this.#replaceSolver(`solver set to ${this.#settings.values.solver}`),
    };
    settingsThatRebuild[key]?.();
  }

  get #canvasAspect() {
    return this.#frameTarget.width / this.#frameTarget.height;
  }

  #rebuildGrid(reason) {
    this.#frameTarget.resizeToDisplaySize();
    this.#simulation?.destroy();
    this.#simulation = this.#simulationForTheCanvas();
    this.#writeParams(NO_TIME);
    this.#simulation.prepare(this.#scene.depthCodes);
    this.#diagnosticsLog.fogWasReset();
    this.#logger.info(`${this.#gridDescription} built with new fog: ${reason}`);
  }

  #rebuildGridKeepingTheFog(previousCanvasAspect) {
    const previousSimulation = this.#simulation;
    this.#simulation = this.#simulationForTheCanvas();
    this.#params.set(previousViewParams(this.#scene, previousCanvasAspect));
    this.#writeParams(NO_TIME);
    this.#simulation.prepareWithFogOf(previousSimulation, this.#scene.depthCodes);
    previousSimulation.destroy();
    this.#logger.info(`${this.#gridDescription} built with the fog of the last grid: canvas resized to ${this.#frameTarget.width}×${this.#frameTarget.height}`);
  }

  #simulationForTheCanvas() {
    const { quality: preset, solver } = this.#settings.values;
    const quality = QUALITY_PRESETS[preset];
    this.#renderer.forgetBindGroups();
    this.#renderer.resizeFogLayer(...fogLayerSize(this.#frameTarget.width, this.#frameTarget.height, quality));
    return new FogSimulation({
      device: this.#device, kernels: this.#kernels, noise: this.#noise, gridSize: gridSize(preset, this.#canvasAspect), Solver: solverClass(solver), quality,
    });
  }

  get #gridDescription() {
    return `${this.#settings.values.quality} grid ${this.#simulation.field.size.join('×')}`;
  }

  async #replaceSolver(reason) {
    const requestedSolverId = this.#settings.values.solver;
    await this.#kernels.prepare(solverClass(requestedSolverId).kernels);
    if (requestedSolverId !== this.#settings.values.solver || this.#phase !== ENGINE_PHASES.running) {
      this.#logger.info(`solver ${requestedSolverId} not applied: the setting or the engine changed while it compiled`);
      return;
    }
    this.#simulation.replaceSolver(solverClass(requestedSolverId), QUALITY_PRESETS[this.#settings.values.quality], this.#scene.depthCodes);
    this.#diagnosticsLog.fogWasReset();
    this.#logger.info(`solver replaced by ${requestedSolverId} and the fog reset to its base state: ${reason}`);
  }

  #writeParams(frameTime) {
    const settings = this.#settings.values;
    this.#params.set({
      ...simulationParams({
        settings, scene: this.#scene, gridSize: this.#simulation.field.size, cellCount: this.#simulation.field.cellCount,
        canvasAspect: this.#canvasAspect,
        elapsedSeconds: this.#elapsedSeconds, driftedMetres: this.#driftedMetres,
        frameIndex: this.#frameIndex, stepSeconds: frameTime.simulationSeconds,
        secondsSinceLight: this.#simulation.secondsSinceLight,
      }),
      ...this.#simulation.solver.solverParams(frameTime),
    });
    const windSources = this.#pointerWind.windSources({
      nowSeconds: this.#clock.nowSeconds(),
      realSeconds: frameTime.realSeconds,
      strength: settings.windStrength,
      radius: settings.windRadius,
    });
    this.#windSourceCount = windSources.length;
    this.#params.setWindSources(windSources);
    const vortices = this.#pointerWind.vortices({ nowSeconds: this.#clock.nowSeconds(), strength: settings.windStrength });
    this.#reportVortexCountChange(vortices);
    const latestWindCentre = windSources[0] ?? vortices[0];
    if (latestWindCentre !== undefined) this.#probedUv = { u: latestWindCentre.u, v: latestWindCentre.v };
    this.#params.setVortices(vortices);
    this.#params.upload();
  }

  #reportVortexCountChange(vortices) {
    if (vortices.length === this.#vortexCount) return;
    const vortexDescriptions = vortices.map((vortex) => `at ${vortex.u.toFixed(2)},${vortex.v.toFixed(2)} radius ${vortex.radius.toFixed(2)} spin ${vortex.spin}`);
    this.#logger.info(`vortices ${this.#vortexCount} to ${vortices.length}${vortexDescriptions.length > 0 ? `: ${vortexDescriptions.join('; ')}` : ''}`);
    this.#vortexCount = vortices.length;
  }

  #encodeFrame() {
    const isTimed = this.#timer?.canMeasureThisFrame ?? false;
    const encoder = this.#device.createCommandEncoder({ label: 'frame' });
    const pass = encoder.beginComputePass({ label: 'simulation', timestampWrites: isTimed ? this.#timer.startWrites : undefined });
    this.#simulation.encodeStep(pass, this.#scene.depthCodes, this.#frameIndex);
    const field = this.#simulation.field;
    const diagnostics = field.diagnostics;
    const isDiagnosed = this.#diagnosticsLog.isReadingDue && diagnostics.canMeasure;
    if (isDiagnosed) diagnostics.measure(pass, field, this.#probedUv);
    pass.end();
    this.#renderer.render(encoder, this.#frameTarget.currentView(), field, this.#scene, isTimed ? this.#timer.endWrites : undefined);
    if (isTimed) this.#timer.copyResults(encoder);
    if (isDiagnosed) diagnostics.copyForReading(encoder);
    this.#device.queue.submit([encoder.finish()]);
    if (isDiagnosed) {
      this.#diagnosticsLog.report(diagnostics.read(), {
        solverId: this.#settings.values.solver, preset: this.#settings.values.quality, gridSize: field.size,
        framesPerSecond: this.stats.framesPerSecond, windSourceCount: this.#windSourceCount,
      });
    }
    this.#framesInFlight++;
    this.#device.queue.onSubmittedWorkDone().then(() => { this.#framesInFlight--; });
    if (isTimed) this.#timer.readResultsIfStillAvailable();
  }
}

function fogLayerSize(canvasWidth, canvasHeight, quality) {
  const scaledPixels = canvasWidth * canvasHeight * quality.renderScale * quality.renderScale;
  const scale = quality.renderScale * Math.min(1, Math.sqrt(quality.mostFogLayerPixels / scaledPixels));
  return [Math.max(1, Math.round(canvasWidth * scale)), Math.max(1, Math.round(canvasHeight * scale))];
}
