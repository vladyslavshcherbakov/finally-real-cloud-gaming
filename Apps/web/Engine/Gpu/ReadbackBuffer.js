export class ReadbackBuffer {
  #buffer;
  #isReading = false;

  constructor(device, label, byteCount) {
    this.#buffer = device.createBuffer({ label, size: byteCount, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  get isFree() {
    return !this.#isReading;
  }

  copyFrom(encoder, sourceBuffer) {
    this.#isReading = true;
    encoder.copyBufferToBuffer(sourceBuffer, 0, this.#buffer, 0, this.#buffer.size);
  }

  async bytes() {
    try {
      await this.#buffer.mapAsync(GPUMapMode.READ);
      const bytes = this.#buffer.getMappedRange().slice(0);
      this.#buffer.unmap();
      return bytes;
    } finally {
      this.#isReading = false;
    }
  }

  destroy() {
    this.#buffer.destroy();
  }
}
