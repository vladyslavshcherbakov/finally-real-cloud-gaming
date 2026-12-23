import { FogField } from './Field/FogField.js';

const LIGHT_UPDATE_EVERY_FRAMES = 2;

export class FogSimulation {
  #device;
  #kernels;
  #field;
  #solver;
  #secondsSinceLight = Infinity;

  constructor({ device, kernels, noise, gridSize, Solver, quality }) {
    this.#device = device;
    this.#kernels = kernels;
    this.#field = new FogField(device, kernels, noise, gridSize);
    this.#solver = this.#createdSolver(Solver, quality);
  }

  get field() {
    return this.#field;
  }

  get solver() {
    return this.#solver;
  }

  get secondsSinceLight() {
    return this.#secondsSinceLight;
  }

  prepare(sceneDepth) {
    this.#prepareGrid(sceneDepth, (pass) => this.#field.resetFog(pass));
  }

  prepareWithFogOf(previousSimulation, sceneDepth) {
    this.#prepareGrid(sceneDepth, (pass) => this.#field.carryFogOver(pass, previousSimulation.field));
  }

  replaceSolver(Solver, quality) {
    this.#solver.destroy();
    this.#kernels.forgetBindGroups();
    this.#solver = this.#createdSolver(Solver, quality);
    this.resetFog();
  }

  resetFog() {
    this.#submitComputeWork('reset fog', (pass) => this.#field.resetFog(pass));
    this.#solver.reset();
    this.#secondsSinceLight = Infinity;
  }

  advance(simulationSeconds) {
    this.#secondsSinceLight += simulationSeconds;
  }

  encodeStep(pass, frameIndex) {
    this.#field.measureOpeningFog(pass);
    this.#field.measureWindReach(pass);
    this.#solver.step(pass);
    this.#field.transportFog(pass);
    this.#field.updateShownFog(pass);
    if (frameIndex % LIGHT_UPDATE_EVERY_FRAMES === 0) {
      this.#field.computeLight(pass);
      this.#secondsSinceLight = 0;
    }
  }

  destroy() {
    this.#solver.destroy();
    this.#field.destroy();
    this.#kernels.forgetBindGroups();
  }

  #prepareGrid(sceneDepth, fillWithFog) {
    this.#submitComputeWork('prepare grid', (pass) => {
      this.#field.buildSolids(pass, sceneDepth);
      fillWithFog(pass);
      this.#field.measureOpeningFog(pass);
      this.#field.measureWindReach(pass);
      this.#field.computeLight(pass);
    });
    this.#secondsSinceLight = 0;
  }

  #createdSolver(Solver, quality) {
    const solver = new Solver({ device: this.#device, kernels: this.#kernels, field: this.#field, quality });
    solver.reset();
    return solver;
  }

  #submitComputeWork(label, encodePasses) {
    const encoder = this.#device.createCommandEncoder({ label });
    const pass = encoder.beginComputePass({ label });
    encodePasses(pass);
    pass.end();
    this.#device.queue.submit([encoder.finish()]);
  }
}
