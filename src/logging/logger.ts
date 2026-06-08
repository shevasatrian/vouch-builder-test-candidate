import pino from "pino";
import { config } from "../config";

/**
 * Structured JSON logging. Every line is machine-parseable so another builder —
 * or an AI agent — can debug a bad handover in production by filtering on
 * hotelId / morningDate / correlationId and reading the stage events.
 *
 * In dev (pretty TTY) we use pino-pretty if available; in prod it's raw JSON.
 */
const isDev = process.stdout.isTTY && process.env.NODE_ENV !== "production";

export const logger = pino({
  level: config.logLevel,
  base: { service: "night-handover" },
  ...(isDev
    ? {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname,service" },
        },
      }
    : {}),
});

export type Logger = pino.Logger;

/** A request-scoped child logger bound to the hotel/night context. */
export function requestLogger(ctx: {
  correlationId: string;
  hotelId: string;
  morningDate: string;
  shiftKey?: string;
}): Logger {
  return logger.child(ctx);
}
