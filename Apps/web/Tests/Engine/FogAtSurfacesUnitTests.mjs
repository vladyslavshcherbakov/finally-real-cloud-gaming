import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { simulatedFogInBrowser } from './simulatedFogInBrowser.mjs';
import { cellAt, mean, sliceDepthMetres } from './gridMeasurements.mjs';
import { SOLVER_IDS } from '../../Engine/Solvers.js';

const STEPS_PER_SECOND = 30;
const GUST = { u: 0.5, v: 0.5, velocityU: 0, velocityV: 0, radius: 0.3, strength: 1, outwardStrength: 0 };
const GUST_DOWN = { ...GUST, velocityV: 3 };
const GUST_TO_THE_RIGHT = { ...GUST, velocityU: 3 };
const LARGEST_UNSEEN_STRIPE = 0.02;

const ROAD_GRID_SIZE = [12, 56, 24];
const ROAD_SLICE_BY_ROW = Array.from({ length: ROAD_GRID_SIZE[1] }, (_, row) => 8.6 - 0.09 * row);
const ROAD_METRES_BY_ROW = ROAD_SLICE_BY_ROW.map((slice) => sliceDepthMetres(ROAD_GRID_SIZE, slice));

const POST_GRID_SIZE = [24, 24, 24];
const FIRST_POST_COLUMN = 11;

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

for (const solverId of SOLVER_IDS) {
  test(`fogOnASlopingRoad_afterASwipeAlongItWithTheSolver_${solverId}_hasNoStripesAcrossTheRoad`, async () => {
    const { densities } = await simulatedFogInBrowser(harness, {
      solverId, gridSize: ROAD_GRID_SIZE, surfaceMetresByRow: ROAD_METRES_BY_ROW, script: [...swipeDown(), { seconds: 0.3, stepsPerSecond: STEPS_PER_SECOND }],
    });

    const fogByRow = ROAD_METRES_BY_ROW.map((metres, row) => fogShareInFrontOf(metres, densities, row));
    const { stripe, row } = strongestStripe(fogByRow);
    assert.ok(stripe < LARGEST_UNSEEN_STRIPE, `row ${row} differs by ${stripe} from the rows next to it, fog by row: ${fogByRow.map((share) => share.toFixed(2))}`);
  });
}

test('fogOnASlopingRoad_nextToTheGround_isLitLikeTheFogInFrontOfIt', async () => {
  const { opticalDepthsToSun } = await simulatedFogInBrowser(harness, {
    solverId: 'curl', gridSize: ROAD_GRID_SIZE, surfaceMetresByRow: ROAD_METRES_BY_ROW, script: [{ seconds: 0.5, stepsPerSecond: STEPS_PER_SECOND }],
  });

  const extraOpticalDepths = ROAD_SLICE_BY_ROW.map((roadSlice, row) => {
    const cellNextToTheGround = [ROAD_GRID_SIZE[0] / 2, row, Math.floor(roadSlice)];
    const cellInFrontOfIt = cellNextToTheGround.with(2, Math.floor(roadSlice) - 1);
    return opticalDepthsToSun[cellAt(ROAD_GRID_SIZE, cellNextToTheGround)] - opticalDepthsToSun[cellAt(ROAD_GRID_SIZE, cellInFrontOfIt)];
  });
  assert.ok(Math.max(...extraOpticalDepths) < 0.3, `extra optical depth to the sun by row: ${extraOpticalDepths.map((depth) => depth.toFixed(2))}`);
});

test('fogInAValley_belowTheGroundOfTheCamera_isLitAsIfTheCameraStoodFarAboveTheGround', async () => {
  const opticalDepthsBelowTheGround = await opticalDepthsInAValley({ cameraHeightMetres: 1.6 });
  const opticalDepthsAboveTheGround = await opticalDepthsInAValley({ cameraHeightMetres: 1000 });

  const largestDifference = Math.max(...opticalDepthsBelowTheGround.map((opticalDepth, cell) => Math.abs(opticalDepth - opticalDepthsAboveTheGround[cell])));
  assert.ok(largestDifference < 0.5, `largest difference of the optical depth to the sun: ${largestDifference}`);
});

test('fogBlownAcrossARailing_threeCellsWide_isNotSqueezedAgainstIt', async () => {
  const { densities } = await simulatedFogInBrowser(harness, {
    solverId: 'mpm', gridSize: POST_GRID_SIZE, surfaceMetresByColumn: farWallBehindAPost({ columnCount: 3 }),
    script: [{ seconds: 0.3, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST_TO_THE_RIGHT] }],
  });

  const thickestFogBeforeTheRailing = Math.max(...fogOfAColumn(densities, FIRST_POST_COLUMN - 1).slice(0, 12));
  assert.ok(thickestFogBeforeTheRailing < 1.5, `thickest fog before the railing: ${thickestFogBeforeTheRailing} of the base fog`);
});

test('fogBehindTheEdgeOfAWall_whenTheFogBesideItIsBlownAway_isGoneToo', async () => {
  const { densities } = await simulatedFogInBrowser(harness, {
    solverId: 'flip', gridSize: POST_GRID_SIZE, surfaceMetresByColumn: farWallBehindAPost({ columnCount: 6 }),
    script: [{ seconds: 0.4, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST_DOWN] }, { seconds: 0.3, stepsPerSecond: STEPS_PER_SECOND }],
  });

  const fogBehindTheEdge = mean(fogOfAColumn(densities, FIRST_POST_COLUMN).slice(11, 15));
  const fogBesideTheWall = mean(fogOfAColumn(densities, FIRST_POST_COLUMN - 1).slice(11, 15));
  assert.ok(fogBehindTheEdge < fogBesideTheWall + 0.05, `fog behind the edge of the wall: ${fogBehindTheEdge}, beside the wall: ${fogBesideTheWall}`);
});

async function opticalDepthsInAValley({ cameraHeightMetres }) {
  const gridSize = [8, 16, 16];
  const valleyMetres = 100;
  const { opticalDepthsToSun } = await simulatedFogInBrowser(harness, {
    solverId: 'curl', gridSize, surfaceMetresByRow: [valleyMetres], cameraHeightMetres, script: [{ seconds: 0.5, stepsPerSecond: STEPS_PER_SECOND }],
  });
  const [width, height] = gridSize;
  return opticalDepthsToSun.filter((_, cell) => sliceDepthMetres(gridSize, Math.floor(cell / (width * height))) < valleyMetres);
}

function swipeDown() {
  const steps = 9;
  return Array.from({ length: steps }, (_, step) => ({ stepCount: 1, stepsPerSecond: STEPS_PER_SECOND, windSources: [{ ...GUST_DOWN, v: (step + 0.5) / steps }] }));
}

function farWallBehindAPost({ columnCount }) {
  const postMetres = sliceDepthMetres(POST_GRID_SIZE, 6.4);
  const wallMetres = sliceDepthMetres(POST_GRID_SIZE, 18.5);
  const isPost = (column) => column >= FIRST_POST_COLUMN && column < FIRST_POST_COLUMN + columnCount;
  return Array.from({ length: POST_GRID_SIZE[0] }, (_, column) => (isPost(column) ? postMetres : wallMetres));
}

function fogShareInFrontOf(surfaceMetres, densities, row) {
  let fogMetres = 0;
  for (let slice = 0; sliceDepthMetres(ROAD_GRID_SIZE, slice) < surfaceMetres; slice++) {
    const metresInTheSlice = Math.min(sliceDepthMetres(ROAD_GRID_SIZE, slice + 1), surfaceMetres) - sliceDepthMetres(ROAD_GRID_SIZE, slice);
    fogMetres += densities[cellAt(ROAD_GRID_SIZE, [ROAD_GRID_SIZE[0] / 2, row, slice])] * metresInTheSlice;
  }
  return fogMetres / (surfaceMetres - sliceDepthMetres(ROAD_GRID_SIZE, 0));
}

function strongestStripe(fogByRow) {
  const stripes = fogByRow.map((share, row) => (row === 0 || row === fogByRow.length - 1 ? 0 : Math.abs(share - (fogByRow[row - 1] + fogByRow[row + 1]) / 2)));
  const stripe = Math.max(...stripes);
  return { stripe, row: stripes.indexOf(stripe) };
}

function fogOfAColumn(densities, column) {
  const [, height, depth] = POST_GRID_SIZE;
  return Array.from({ length: depth }, (_, slice) => densities[cellAt(POST_GRID_SIZE, [column, height / 2, slice])]);
}
