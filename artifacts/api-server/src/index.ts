import app from "./app";
import { logger } from "./lib/logger";
import { startMountainAutoHeroQueue } from "./services/artwork/mountainAutoHeroService.js";
import { startMeasurementRetention } from "./routes/openai-measurement-admin";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// ── Process-level error guards ────────────────────────────────────────────────
// Log and exit cleanly instead of hanging or crashing silently.

process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception — shutting down");
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection — shutting down");
  process.exit(1);
});

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  startMountainAutoHeroQueue();
  startMeasurementRetention();
});
