import type { NextFunction, Request, Response } from "express";
import { ApiUnavailableError, sendError } from "../utils/httpError.js";
import { config } from "../config.js";
import { getUsageStats, provider } from "../services/provider.js";

/** Health check, and what the client needs to know about the data source. Calls no external API. */
export function health(_req: Request, res: Response): void {
  const { id, name, url, season, leagues, features } = provider;
  res.json({ ok: true, season, provider: { id, name, url }, leagues, features });
}

export async function status(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // `usage` counts real API calls made by THIS server since it started.
    res.json({ provider: provider.id, ...(await provider.getStatus()), usage: getUsageStats() });
  } catch (err) {
    // While the circuit breaker is open we do not call the provider, but our own numbers are still useful.
    if (err instanceof ApiUnavailableError) {
      sendError(res, 503, "API_UNAVAILABLE", "The football data provider is unavailable right now", { usage: getUsageStats() });
      return;
    }
    next(err);
  }
}

/**
 * GET /api/_ip (only when DEBUG_IP_ENDPOINT=true). Shows what Express believes about the caller's IP,
 * to check the "trust proxy" hop count after deploying. Turn it off again afterwards.
 */
export function whoami(req: Request, res: Response): void {
  res.json({
    ip: req.ip, // the address rate limits will use: this should be YOUR public IP
    ips: req.ips, // the addresses Express trusts, nearest proxy last
    trustProxyHops: config.trustProxyHops,
    forwardedFor: req.headers["x-forwarded-for"] ?? null, // the raw header Express received
    socketAddress: req.socket.remoteAddress ?? null, // the proxy that connected to us
  });
}
