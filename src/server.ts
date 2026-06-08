import { readFileSync } from "node:fs";
import { join } from "node:path";
import express, { type Request, type Response } from "express";
import { config } from "./config";
import { renderHtml } from "./handover/render";
import { makeLlmClient } from "./llm";
import { logger } from "./logging/logger";
import { generateHandover } from "./pipeline";
import { HandoverRequestSchema, type Handover } from "./types";

const app = express();
app.use(express.json({ limit: "2mb" }));

const llm = makeLlmClient(config);

/** Whether the client wants HTML (explicit ?format=html or Accept: text/html). */
function wantsHtml(req: Request): boolean {
  if (typeof req.query.format === "string") return req.query.format.toLowerCase() === "html";
  return req.accepts(["json", "html"]) === "html";
}

function respond(req: Request, res: Response, handover: Handover): void {
  if (wantsHtml(req)) {
    res.type("html").send(renderHtml(handover));
  } else {
    res.json(handover);
  }
}

app.get("/healthz", (_req, res) => {
  res.json({ status: "ok", llmMode: llm.mode, model: config.model });
});

/**
 * Primary contract: input arrives as DATA in the request body.
 * Body: { hotelId?, hotel?, morningDate?, events: RawEvent[], nightLogs: [{text, shiftDate?}] }
 * Also accepts the events.json shape ({ hotel, events }) directly.
 */
app.post("/handover", async (req: Request, res: Response) => {
  const parsed = HandoverRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request", issues: parsed.error.issues });
    return;
  }
  // Allow morningDate via query for convenience.
  if (typeof req.query.morningDate === "string") parsed.data.morningDate = req.query.morningDate;

  try {
    const handover = await generateHandover(parsed.data, llm);
    respond(req, res, handover);
  } catch (err) {
    logger.error({ err }, "Handover generation failed");
    res.status(500).json({ error: "handover_failed", message: (err as Error).message });
  }
});

/**
 * Convenience demo: loads the committed sample data (data/events.json +
 * data/night-logs.md) and runs it through the SAME pipeline, so the deliverable
 * curl is a one-liner. Reads files only here, never on the primary /handover path.
 */
async function handleDemo(req: Request, res: Response): Promise<void> {
  try {
    const dataDir = join(process.cwd(), "data");
    const eventsFile = JSON.parse(readFileSync(join(dataDir, "events.json"), "utf8"));
    const nightLogText = readFileSync(join(dataDir, "night-logs.md"), "utf8");

    const body = {
      hotel: eventsFile.hotel,
      hotelId: eventsFile.hotel?.id,
      events: eventsFile.events,
      nightLogs: [{ text: nightLogText, shiftDate: "2026-05-27" }],
      morningDate: typeof req.query.morningDate === "string" ? req.query.morningDate : undefined,
    };

    const parsed = HandoverRequestSchema.parse(body);
    const handover = await generateHandover(parsed, llm);
    respond(req, res, handover);
  } catch (err) {
    logger.error({ err }, "Demo handover failed");
    res.status(500).json({ error: "demo_failed", message: (err as Error).message });
  }
}

app.get("/demo", handleDemo);
app.post("/demo", handleDemo);

app.get("/", (_req, res) => {
  res.type("text").send(
    [
      "Vouch night-shift handover service",
      "",
      "GET  /healthz            liveness",
      "GET  /demo               run the committed sample (JSON; add ?format=html for the page)",
      "POST /handover           generate from posted data { events, nightLogs }",
      "",
      "Try: curl -s <host>/demo | jq",
    ].join("\n"),
  );
});

if (require.main === module) {
  app.listen(config.port, () => {
    logger.info({ port: config.port, llmMode: llm.mode }, "Night-handover service listening");
  });
}

export { app };
