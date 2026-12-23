import { FrameTime } from './FrameTime.js';

const AVERAGE_SMOOTHING = 0.05;

export class FramePace {
  #secondsSinceDrawnFrame = 0;
  #averageSecondsBetweenDrawnFrames = null;

  get framesPerSecond() {
    return this.#averageSecondsBetweenDrawnFrames ? 1 / this.#averageSecondsBetweenDrawnFrames : 0;
  }

  frameRequested(frameTime) {
    this.#secondsSinceDrawnFrame += frameTime.realSeconds;
  }

  frameDrawn() {
    const drawnFrameTime = new FrameTime(this.#secondsSinceDrawnFrame);
    this.#secondsSinceDrawnFrame = 0;
    this.#averageSecondsBetweenDrawnFrames = this.#averageWith(drawnFrameTime.realSeconds);
    return drawnFrameTime;
  }

  #averageWith(seconds) {
    if (this.#averageSecondsBetweenDrawnFrames === null) return seconds;
    return this.#averageSecondsBetweenDrawnFrames + (seconds - this.#averageSecondsBetweenDrawnFrames) * AVERAGE_SMOOTHING;
  }
}
