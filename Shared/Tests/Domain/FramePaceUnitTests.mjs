import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FramePace } from '../../Domain/Entities/FramePace.js';
import { FrameTime } from '../../Domain/Entities/FrameTime.js';

test('drawnFrame_afterASkippedRequest_lastsAsLongAsBothRequests', () => {
  const pace = new FramePace();
  pace.frameRequested(new FrameTime(0.0125));
  pace.frameRequested(new FrameTime(0.0125));

  const frameTime = pace.frameDrawn();

  assert.equal(frameTime.realSeconds, 0.025);
  assert.equal(frameTime.simulationSeconds, 0.025);
});

test('drawnFrame_afterAnotherDrawnFrame_countsOnlyItsOwnRequest', () => {
  const pace = new FramePace();
  pace.frameRequested(new FrameTime(0.025));
  pace.frameDrawn();
  pace.frameRequested(new FrameTime(0.0125));

  const frameTime = pace.frameDrawn();

  assert.equal(frameTime.realSeconds, 0.0125);
});

test('drawnFrame_afterManySkippedRequests_movesTheFogByTheLongestStep', () => {
  const pace = new FramePace();
  for (let request = 0; request < 10; request++) pace.frameRequested(new FrameTime(0.0625));

  const frameTime = pace.frameDrawn();

  assert.equal(frameTime.realSeconds, 0.625);
  assert.equal(frameTime.simulationSeconds, 1 / 30);
});

test('framesPerSecond_whenEverySecondRequestIsSkipped_isHalfTheRequests', () => {
  const pace = new FramePace();

  for (let frame = 0; frame < 5; frame++) {
    pace.frameRequested(new FrameTime(0.015625));
    pace.frameRequested(new FrameTime(0.015625));
    pace.frameDrawn();
  }

  assert.equal(pace.framesPerSecond, 32);
});

test('framesPerSecond_afterThePageWasHiddenForAMinute_isTheSameAsBefore', () => {
  const pace = new FramePace();
  for (let frame = 0; frame < 5; frame++) {
    pace.frameRequested(new FrameTime(0.015625));
    pace.frameDrawn();
  }

  pace.frameRequested(new FrameTime(60));
  pace.frameDrawn();

  assert.equal(pace.framesPerSecond, 64);
});

test('framesPerSecond_whenEveryFrameTakesHalfASecond_isTwo', () => {
  const pace = new FramePace();

  for (let frame = 0; frame < 5; frame++) {
    pace.frameRequested(new FrameTime(0.5));
    pace.frameDrawn();
  }

  assert.equal(pace.framesPerSecond, 2);
});

test('framesPerSecond_beforeAFrameIsDrawn_isZero', () => {
  const pace = new FramePace();

  pace.frameRequested(new FrameTime(0.015625));

  assert.equal(pace.framesPerSecond, 0);
});
