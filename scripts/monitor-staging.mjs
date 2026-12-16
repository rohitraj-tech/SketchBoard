import process from 'node:process';
import console from 'node:console';
import { setTimeout as delay } from 'node:timers/promises';
import { probeService, stagingOrigin } from '../apps/server/src/operations/probe.ts';

// A sleeping free instance may serve a startup page. Retry once after the
// wake-up window and preserve a failure exit code for GitHub Actions.
const origin = stagingOrigin(process.env.STAGING_ORIGIN);
try {
  console.info(await probeService(origin));
} catch (error) {
  console.warn(error.message, 'Retrying once after 75 seconds.');
  await delay(75_000);
  console.info(await probeService(origin));
}
