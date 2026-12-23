import { FrameTime } from './FrameTime.js';

const AVERAGE_SMOOTHING = 0.05;
const SHORTEST_PAUSE_SECONDS = 1;

export class FramePace {
  #secondsSinceDrawnFrame = 0;
  #secondsSinceDrawnFrameWithoutPauses = 0;
  #averageSecondsBetweenDrawnFrames = null;

  get framesPerSecond() {
    return this.#averageSecondsBetweenDrawnFrames ? 1 / this.#averageSecondsBetweenDrawnFrames : 0;
  }

  frameRequested(frameTime) {
    this.#secondsSinceDrawnFrame += frameTime.realSeconds;
    if (frameTime.realSeconds < SHORTEST_PAUSE_SECONDS) this.#secondsSinceDrawnFrameWithoutPauses += frameTime.realSeconds;
  }

  frameDrawn() {
    const drawnFrameTime = new FrameTime(this.#secondsSinceDrawnFrame);
    this.#averageSecondsBetweenDrawnFrames = this.#averageWithTheDrawnFrame();
    this.#secondsSinceDrawnFrame = 0;
    this.#secondsSinceDrawnFrameWithoutPauses = 0;
    return drawnFrameTime;
  }

  #averageWithTheDrawnFrame() {
    const averageSeconds = this.#averageSecondsBetweenDrawnFrames;
    const drawnFrameSeconds = this.#secondsSinceDrawnFrameWithoutPauses;
    if (drawnFrameSeconds === 0) return averageSeconds;
    if (averageSeconds === null) return drawnFrameSeconds;
    return averageSeconds + (drawnFrameSeconds - averageSeconds) * AVERAGE_SMOOTHING;
  }
}
