import { createApp } from './app.js';
import { environment } from './config/environment.js';

const app = createApp();

// Listening is intentionally isolated here so tests can exercise `createApp` without opening a port.
app.listen(environment.PORT, () => {
  console.info(`SketchBoard server is listening on port ${environment.PORT}.`);
});
