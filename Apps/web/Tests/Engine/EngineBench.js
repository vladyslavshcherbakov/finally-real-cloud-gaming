import { requestGpuDevice } from '../../Engine/Gpu/GpuDevice.js';
import { ShaderLibrary } from '../../Engine/Gpu/ShaderLibrary.js';
import { KernelLibrary } from '../../Engine/Gpu/Kernel.js';
import { ParamsBuffer } from '../../Engine/Gpu/ParamsBuffer.js';
import { createTexture3D, halfFloatBits } from '../../Engine/Gpu/gpuResources.js';
import { FogRenderer, FOG_RENDERER_SHADERS } from '../../Engine/Render/FogRenderer.js';
import { Logger } from '../../../../Shared/Logging/Logger.js';

export const NEAR_SLICE_METRES = 1;
export const FAR_SLICE_METRES = 350;
export const TAN_HALF_FOV_X = 0.6;

const VALUES_PER_VECTOR = 4;
const HALF_FLOAT_BYTES = 2;
const VECTOR_BYTES = VALUES_PER_VECTOR * HALF_FLOAT_BYTES;
const COPY_ROW_ALIGNMENT = 256;
const SOLID_TEXEL = [255, 0, 0, 255];
const FLOW_NOISE_LATTICE = [4, 4, 4];
const LARGEST_FLOW_NOISE = 7;

export class EngineBench {
  #params;

  constructor(device, kernels, params) {
    this.#params = params;
    this.device = device;
    this.kernels = kernels;
  }

  static async open(kernelSpecs) {
    const logger = new Logger('bench', { sink: console });
    const { device } = await requestGpuDevice(logger);
    const params = new ParamsBuffer(device);
    const shaders = await ShaderLibrary.load(kernelSpecs.map((spec) => spec.shader));
    const kernels = new KernelLibrary(device, shaders, params, logger);
    await kernels.prepare(kernelSpecs);
    return new EngineBench(device, kernels, params);
  }

  async createFogRenderer(targetFormat) {
    return FogRenderer.create(this.device, await ShaderLibrary.load(FOG_RENDERER_SHADERS), this.#params, targetFormat);
  }

  setParams(valuesByName) {
    this.#params.set(valuesByName);
    this.#params.upload();
  }

  setWind({ windSources = [], vortices = [] }) {
    this.#params.setWindSources(windSources);
    this.#params.setVortices(vortices);
    this.#params.upload();
  }

  submit(encodePass) {
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    encodePass(pass);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  writeVectors(texture, vectorAt) {
    const { width, height, depthOrArrayLayers: depth } = texture;
    const halves = new Uint16Array(width * height * depth * VALUES_PER_VECTOR);
    for (let cell = 0; cell < width * height * depth; cell++) halves.set(vectorAt(cellPosition(cell, texture)).map(halfFloatBits), cell * VALUES_PER_VECTOR);
    this.device.queue.writeTexture({ texture }, halves, { bytesPerRow: width * VECTOR_BYTES, rowsPerImage: height }, [width, height, depth]);
  }

  writeSolids(texture, isSolidAt) {
    const { width, height, depthOrArrayLayers: depth } = texture;
    const texels = new Uint8Array(width * height * depth * SOLID_TEXEL.length);
    for (let cell = 0; cell < width * height * depth; cell++) {
      if (isSolidAt(cellPosition(cell, texture), cell)) texels.set(SOLID_TEXEL, cell * SOLID_TEXEL.length);
    }
    this.device.queue.writeTexture({ texture }, texels, { bytesPerRow: width * SOLID_TEXEL.length, rowsPerImage: height }, [width, height, depth]);
  }

  async readVectors(texture) {
    const { width, height, depthOrArrayLayers: depth } = texture;
    const paddedRowBytes = Math.ceil((width * VECTOR_BYTES) / COPY_ROW_ALIGNMENT) * COPY_ROW_ALIGNMENT;
    const readback = this.device.createBuffer({ size: paddedRowBytes * height * depth, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: readback, bytesPerRow: paddedRowBytes, rowsPerImage: height }, [width, height, depth]);
    this.device.queue.submit([encoder.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const paddedHalves = new Uint16Array(readback.getMappedRange().slice(0));
    readback.destroy();
    return Array.from({ length: width * height * depth }, (_, cell) => {
      const [x, y, z] = cellPosition(cell, texture);
      const firstHalf = ((y + height * z) * paddedRowBytes) / HALF_FLOAT_BYTES + x * VALUES_PER_VECTOR;
      return Array.from(paddedHalves.subarray(firstHalf, firstHalf + VALUES_PER_VECTOR), floatFromHalfBits);
    });
  }

  close() {
    this.device.destroy();
  }
}

export function noNoise(device) {
  return { flow: createTexture3D(device, 'no flow noise', [1, 1, 1], 'rgba16float') };
}

export function roughFlowNoise(bench) {
  const flow = createTexture3D(bench.device, 'rough flow noise', FLOW_NOISE_LATTICE, 'rgba16float');
  const random = seededRandom(1);
  const component = () => (random() * 2 - 1) * LARGEST_FLOW_NOISE;
  bench.writeVectors(flow, () => [component(), component(), component(), 0.5]);
  return { flow };
}

export function gridParams([gridWidth, gridHeight, gridDepth]) {
  return {
    gridWidth, gridHeight, gridDepth, cellCount: gridWidth * gridHeight * gridDepth, canvasAspect: gridWidth / gridHeight,
    nearSliceMetres: NEAR_SLICE_METRES, farSliceMetres: FAR_SLICE_METRES, sliceLogRange: Math.log(FAR_SLICE_METRES / NEAR_SLICE_METRES),
    tanHalfFovX: TAN_HALF_FOV_X, tanHalfFovY: (TAN_HALF_FOV_X * gridHeight) / gridWidth,
  };
}

export function evenBaseFog(density) {
  return { baseSmog: density, clumps: 0, heightFalloffMetres: 1, groundNormalY: 1, groundOffsetMetres: -1e6 };
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function cellPosition(cell, { width, height }) {
  return [cell % width, Math.floor(cell / width) % height, Math.floor(cell / (width * height))];
}

function floatFromHalfBits(bits) {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  if (exponent === 0) return sign * 2 ** -14 * (fraction / 1024);
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}
