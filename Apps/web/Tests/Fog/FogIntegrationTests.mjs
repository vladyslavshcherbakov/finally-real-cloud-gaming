import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { SOLVER_IDS } from '../../Engine/Solvers.js';
import { DEBUG_VIEWS } from '../../../../Shared/Domain/Entities/Settings.js';

const WHOLE_FRAME = { left: 0, right: 1, top: 0, bottom: 1 };
const SWEEP = { fromX: 60, toX: 260, y: 120, moves: 20, framesPerMove: 1, passes: 3 };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('fog_whenTheGameOpens_hidesMostOfThePhoto', async () => {
  const environment = await harness.openEnvironment();
  await environment.advance(3);

  const difference = await environment.differenceFromPhoto(WHOLE_FRAME);

  assert.ok(difference > 0.15, `mean difference from the photo: ${difference}`);
  assert.deepEqual(await environment.problems(), []);
  await environment.close();
});

test('fog_whenLeftAlone_doesNotThinByItself', async () => {
  const environment = await harness.openEnvironment({ fogThickness: 2 });
  await environment.advance(3);
  const differenceAtStart = await environment.differenceFromPhoto(WHOLE_FRAME);

  await environment.advanceSeconds(2);

  const differenceAfterWaiting = await environment.differenceFromPhoto(WHOLE_FRAME);
  assert.ok(differenceAfterWaiting > differenceAtStart * 0.97,
    `mean difference from the photo: ${differenceAtStart} at the start, ${differenceAfterWaiting} two seconds later`);
  assert.deepEqual(await environment.problems(), []);
  await environment.close();
});

test('stillFog_halfADetailPeriodLater_looksTheSame', async () => {
  const environment = await harness.openEnvironment({ fogThickness: 1, detail: 1, detailScale: 0.05, detailFlowPeriod: 1, diffusion: 0 });
  await environment.advance(3);

  const pictureChange = await environment.pictureChangeOver(0.5, WHOLE_FRAME);

  assert.ok(pictureChange < 0.0001, `mean change of the picture: ${pictureChange}`);
  await environment.close();
});

test('fogPattern_whenTheDriftSettingChangesSecondsIntoTheGame_staysWhereItIs', async () => {
  const environment = await harness.openEnvironment({ solver: 'curl', fogThickness: 2, clumps: 1.5, drift: 2 });
  await environment.advanceSeconds(3);

  const pictureChange = await environment.pictureChangeAfterSetting('drift', -2, WHOLE_FRAME);

  assert.ok(pictureChange < 0.001, `mean change of the picture: ${pictureChange}`);
  await environment.close();
});

test('loadingMessage_whileTheFogGrows_showsItsProgressAsAPercentage', async () => {
  const environment = await harness.openEnvironment();

  const messagesShown = await environment.messagesShown();

  assert.ok(messagesShown.some((text) => /^Growing the fog \d+%$/.test(text)), JSON.stringify(messagesShown));
  assert.ok(!messagesShown.some((text) => text.includes('NaN')), JSON.stringify(messagesShown));
  await environment.close();
});

test('framesPerSecond_whenTheGpuIsStillBusyWithEarlierFrames_countsOnlyTheDrawnFrames', async () => {
  const environment = await harness.openEnvironment();
  await environment.advance(1);
  const framesPerSecondWithEveryFrameDrawn = await environment.framesPerSecond();

  await environment.requestFramesAtOnce(4);
  await environment.advance(1);

  const framesPerSecondWithSkippedFrames = await environment.framesPerSecond();
  assert.equal(Math.round(framesPerSecondWithEveryFrameDrawn), 30);
  assert.ok(framesPerSecondWithSkippedFrames < 29, `frames per second: ${framesPerSecondWithSkippedFrames}`);
  await environment.close();
});

test('everySolver_whenTheWindBlows_runsWithoutGpuErrors', async () => {
  const environment = await harness.openEnvironment();
  const problemsBySolver = {};

  for (const solverId of SOLVER_IDS) {
    await environment.changeSetting('solver', solverId);
    await environment.dragMouse({ ...SWEEP, moves: 4, framesPerMove: 1, passes: 1 });
    problemsBySolver[solverId] = await environment.problems();
  }

  assert.deepEqual(problemsBySolver, Object.fromEntries(SOLVER_IDS.map((solverId) => [solverId, []])));
  await environment.close();
});

test('everyDebugView_showsAPictureOfItsOwn', async () => {
  const environment = await harness.openEnvironment();
  await environment.dragMouse({ ...SWEEP, moves: 4, framesPerMove: 1, passes: 1 });

  const fingerprints = await environment.viewFingerprints(DEBUG_VIEWS);

  assert.equal(new Set(Object.values(fingerprints)).size, DEBUG_VIEWS.length, JSON.stringify(fingerprints));
  await environment.close();
});
