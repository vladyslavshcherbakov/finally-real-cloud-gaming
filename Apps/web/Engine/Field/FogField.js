import { createTexture3D, createStorageBuffer } from '../Gpu/gpuResources.js';
import { PressureMultigrid, PRESSURE_MULTIGRID_KERNELS } from './PressureMultigrid.js';
import { FieldDiagnostics, FIELD_DIAGNOSTICS_KERNEL } from './FieldDiagnostics.js';

const VECTOR_FORMAT = 'rgba16float';
const VECTOR_OUT = `write3d:${VECTOR_FORMAT}`;
const SOLIDS_FORMAT = 'rgba8unorm';

const COLUMN_WORKGROUP = [8, 8, 1];
const COLUMN_SURFACE_KERNEL = {
  shader: 'column_surface',
  workgroupSize: COLUMN_WORKGROUP,
  bindings: { sceneDepth: 'texture2d', clampSampler: 'sampler', columnSurfaceOut: VECTOR_OUT },
};
const AIR_END_KERNEL = {
  shader: 'air_end',
  workgroupSize: COLUMN_WORKGROUP,
  bindings: { columnSurface: 'texture3d', airEndOut: VECTOR_OUT },
};
const SOLIDS_KERNEL = {
  shader: 'solids',
  workgroupSize: COLUMN_WORKGROUP,
  bindings: { airEnd: 'texture3d', solidsOut: `write3d:${SOLIDS_FORMAT}` },
};
const OPENING_FOG_KERNEL = {
  shader: 'opening_fog',
  workgroupSize: COLUMN_WORKGROUP,
  bindings: { flowNoise: 'texture3d', repeatSampler: 'sampler', openingFogOut: VECTOR_OUT },
};
const FOG_RESET_KERNEL = {
  shader: 'fog_reset',
  bindings: {
    flowNoise: 'texture3d', repeatSampler: 'sampler', fogOut: VECTOR_OUT, flowOut: VECTOR_OUT,
  },
};
const STOP_AIR_KERNEL = { shader: 'stop_air', bindings: { velocityOut: VECTOR_OUT } };
const FOG_CARRY_OVER_KERNEL = {
  shader: 'fog_carry_over',
  bindings: {
    previousFog: 'texture3d', previousFlow: 'texture3d', flowNoise: 'texture3d', clampSampler: 'sampler', repeatSampler: 'sampler',
    fogOut: VECTOR_OUT, flowOut: VECTOR_OUT,
  },
};
const VORTICITY_KERNEL = {
  shader: 'vorticity',
  bindings: { velocity: 'texture3d', vorticityOut: VECTOR_OUT },
};
const WIND_REACH_KERNEL = {
  shader: 'wind_reach',
  workgroupSize: COLUMN_WORKGROUP,
  bindings: {
    fog: 'texture3d', flow: 'texture3d', airEnd: 'texture3d', openingFog: 'texture3d', clampSampler: 'sampler',
    windBuildUp: 'readWrite:array<f32>', windReachOut: VECTOR_OUT,
  },
};
const FORCES_KERNEL = {
  shader: 'forces',
  bindings: {
    velocity: 'texture3d', vorticity: 'texture3d', windReach: 'texture3d', flowNoise: 'texture3d', repeatSampler: 'sampler', accelerationOut: VECTOR_OUT,
  },
};
const DIVERGENCE_KERNEL = {
  shader: 'divergence',
  bindings: { velocity: 'texture3d', solids: 'texture3d', divergence: 'readWrite:array<f32>' },
};
const PROJECT_KERNEL = {
  shader: 'project',
  bindings: { velocity: 'texture3d', pressure: 'read:array<f32>', solids: 'texture3d', velocityOut: VECTOR_OUT },
};
const FOG_UPDATE_BINDINGS = {
  velocity: 'texture3d', solids: 'texture3d', fog: 'texture3d', flow: 'texture3d', windReach: 'texture3d', openingFog: 'texture3d',
  clampSampler: 'sampler', fogOut: VECTOR_OUT, flowOut: VECTOR_OUT,
};
const FOG_UPDATE_KERNEL = { shader: 'fog_update', bindings: FOG_UPDATE_BINDINGS };
const SHOWN_FOG_KERNEL = { shader: 'shown_fog', bindings: { fog: 'texture3d', shownFogOut: VECTOR_OUT } };
const LIGHT_KERNEL = {
  shader: 'light',
  bindings: { fog: 'texture3d', solids: 'texture3d', windReach: 'texture3d', previousLight: 'texture3d', clampSampler: 'sampler', lightOut: VECTOR_OUT },
};

export const FOG_FIELD_KERNELS = [
  COLUMN_SURFACE_KERNEL, AIR_END_KERNEL, SOLIDS_KERNEL, OPENING_FOG_KERNEL, FOG_RESET_KERNEL, STOP_AIR_KERNEL, FOG_CARRY_OVER_KERNEL,
  WIND_REACH_KERNEL, VORTICITY_KERNEL, FORCES_KERNEL, DIVERGENCE_KERNEL, ...PRESSURE_MULTIGRID_KERNELS, PROJECT_KERNEL, FOG_UPDATE_KERNEL,
  SHOWN_FOG_KERNEL, LIGHT_KERNEL, FIELD_DIAGNOSTICS_KERNEL,
];

export const FOG_FIELD_SHADERS = [...new Set(FOG_FIELD_KERNELS.map((spec) => spec.shader))];

export class FogField {
  #device;
  #kernels;
  #noise;
  #fogIndex = 0;
  #lightIndex = 0;

  constructor(device, kernels, noise, size) {
    this.#device = device;
    this.#kernels = kernels;
    this.#noise = noise;
    this.size = size;
    this.cellCount = size[0] * size[1] * size[2];
    this.columnCount = size[0] * size[1];
    const vectorTexture = (label) => createTexture3D(device, label, size, VECTOR_FORMAT);
    const columnTexture = (label) => createTexture3D(device, label, [size[0], size[1], 1], VECTOR_FORMAT);
    this.velocities = [vectorTexture('velocity A'), vectorTexture('velocity B'), vectorTexture('velocity C')];
    this.velocity = this.velocities[0];
    this.fogTextures = [vectorTexture('fog A'), vectorTexture('fog B')];
    this.flowTextures = [vectorTexture('flow A'), vectorTexture('flow B')];
    this.shownFog = vectorTexture('shown fog');
    this.columnSurface = columnTexture('column surface');
    this.airEnd = columnTexture('air end');
    this.solids = createTexture3D(device, 'solids', size, SOLIDS_FORMAT);
    this.openingFog = vectorTexture('opening fog');
    this.lightTextures = [vectorTexture('light A'), vectorTexture('light B')];
    this.windReach = vectorTexture('wind reach');
    this.windBuildUp = createStorageBuffer(device, 'wind build-up', this.columnCount * 4, GPUBufferUsage.COPY_DST);
    this.vorticity = vectorTexture('vorticity');
    this.acceleration = vectorTexture('acceleration');
    this.divergence = createStorageBuffer(device, 'divergence', this.cellCount * 4);
    this.pressure = createStorageBuffer(device, 'pressure', this.cellCount * 4, GPUBufferUsage.COPY_DST);
    this.pressureSolver = new PressureMultigrid(device, kernels, size, this.divergence, this.pressure);
    this.diagnostics = new FieldDiagnostics(device, kernels);
    this.clampSampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
    });
    this.repeatSampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat',
    });
  }

  get fog() {
    return this.fogTextures[this.#fogIndex];
  }

  get light() {
    return this.lightTextures[this.#lightIndex];
  }

  get flow() {
    return this.flowTextures[this.#fogIndex];
  }

  get noise() {
    return this.#noise;
  }

  buildSolids(pass, sceneDepth) {
    this.#kernels.kernel(COLUMN_SURFACE_KERNEL).dispatch(pass, {
      sceneDepth, clampSampler: this.clampSampler, columnSurfaceOut: this.columnSurface,
    }, this.#columns);
    this.#kernels.kernel(AIR_END_KERNEL).dispatch(pass, { columnSurface: this.columnSurface, airEndOut: this.airEnd }, this.#columns);
    this.#kernels.kernel(SOLIDS_KERNEL).dispatch(pass, { airEnd: this.airEnd, solidsOut: this.solids }, this.#columns);
    this.pressureSolver.buildLevelSolids(pass, this.solids);
  }

  resetFog(pass) {
    this.#fogIndex = 0;
    this.#kernels.kernel(FOG_RESET_KERNEL).dispatch(pass, {
      flowNoise: this.#noise.flow, repeatSampler: this.repeatSampler, fogOut: this.fogTextures[0], flowOut: this.flowTextures[0],
    }, this.size);
    this.#stopAllAir(pass);
  }

  stopAir(pass, velocityTextures) {
    for (const velocityOut of velocityTextures) this.#kernels.kernel(STOP_AIR_KERNEL).dispatch(pass, { velocityOut }, this.size);
  }

  carryFogOver(pass, previousField) {
    this.#fogIndex = 0;
    this.#kernels.kernel(FOG_CARRY_OVER_KERNEL).dispatch(pass, {
      previousFog: previousField.fog, previousFlow: previousField.flow, flowNoise: this.#noise.flow,
      clampSampler: this.clampSampler, repeatSampler: this.repeatSampler, fogOut: this.fogTextures[0], flowOut: this.flowTextures[0],
    }, this.size);
  }

  measureOpeningFog(pass) {
    this.#kernels.kernel(OPENING_FOG_KERNEL).dispatch(pass, {
      flowNoise: this.#noise.flow, repeatSampler: this.repeatSampler, openingFogOut: this.openingFog,
    }, this.#columns);
  }

  measureWindReach(pass) {
    this.#kernels.kernel(WIND_REACH_KERNEL).dispatch(pass, {
      fog: this.fog, flow: this.flow, airEnd: this.airEnd, openingFog: this.openingFog, clampSampler: this.clampSampler,
      windBuildUp: this.windBuildUp, windReachOut: this.windReach,
    }, this.#columns);
  }

  computeAcceleration(pass, velocity) {
    this.#kernels.kernel(VORTICITY_KERNEL).dispatch(pass, { velocity, vorticityOut: this.vorticity }, this.size);
    this.#kernels.kernel(FORCES_KERNEL).dispatch(pass, {
      velocity, vorticity: this.vorticity, windReach: this.windReach, flowNoise: this.#noise.flow, repeatSampler: this.repeatSampler, accelerationOut: this.acceleration,
    }, this.size);
  }

  makeDivergenceFree(pass, velocity, velocityOut) {
    this.#kernels.kernel(DIVERGENCE_KERNEL).dispatch(pass, { velocity, solids: this.solids, divergence: this.divergence }, this.size);
    this.pressureSolver.solve(pass);
    this.#kernels.kernel(PROJECT_KERNEL).dispatch(pass, { velocity, pressure: this.pressure, solids: this.solids, velocityOut }, this.size);
  }

  transportFog(pass) {
    const nextIndex = 1 - this.#fogIndex;
    this.#kernels.kernel(FOG_UPDATE_KERNEL).dispatch(pass, {
      velocity: this.velocity, solids: this.solids, fog: this.fog, flow: this.flow, windReach: this.windReach, openingFog: this.openingFog,
      clampSampler: this.clampSampler, fogOut: this.fogTextures[nextIndex], flowOut: this.flowTextures[nextIndex],
    }, this.size);
    this.#fogIndex = nextIndex;
  }

  updateShownFog(pass) {
    this.#kernels.kernel(SHOWN_FOG_KERNEL).dispatch(pass, { fog: this.fog, shownFogOut: this.shownFog }, this.size);
  }

  computeLight(pass) {
    this.#kernels.kernel(LIGHT_KERNEL).dispatch(pass, {
      fog: this.fog, solids: this.solids, windReach: this.windReach, previousLight: this.light, clampSampler: this.clampSampler,
      lightOut: this.lightTextures[1 - this.#lightIndex],
    }, this.size);
    this.#lightIndex = 1 - this.#lightIndex;
  }

  destroy() {
    const textures = [
      ...this.velocities, ...this.fogTextures, ...this.flowTextures, this.shownFog, this.columnSurface, this.airEnd, this.solids, this.openingFog,
      ...this.lightTextures, this.windReach, this.vorticity, this.acceleration,
    ];
    for (const texture of textures) texture.destroy();
    this.pressureSolver.destroy();
    this.diagnostics.destroy();
    this.windBuildUp.destroy();
    this.divergence.destroy();
    this.pressure.destroy();
  }

  get #columns() {
    return [this.size[0], this.size[1], 1];
  }

  #stopAllAir(pass) {
    this.stopAir(pass, this.velocities);
    this.#device.queue.writeBuffer(this.pressure, 0, new Float32Array(this.cellCount));
    this.#device.queue.writeBuffer(this.windBuildUp, 0, new Float32Array(this.columnCount));
  }
}
