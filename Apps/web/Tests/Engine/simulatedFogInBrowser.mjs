import assert from 'node:assert/strict';

export async function simulatedFogInBrowser(harness, simulation) {
  const { page, pageErrors } = await harness.openModulePage();
  const fogAndAir = await page.evaluate(async (benchArguments) => {
    const { simulatedFog } = await import('/Apps/web/Tests/Engine/SimulationBench.js');
    return simulatedFog(benchArguments);
  }, simulation);
  assert.deepEqual(pageErrors, []);
  await page.close();
  return fogAndAir;
}
