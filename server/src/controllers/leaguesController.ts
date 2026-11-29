import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { sendError } from "../utils/httpError.js";
import { provider } from "../services/provider.js";

// Only our listed leagues are allowed, so nobody can make us spend requests on other leagues.
const paramsSchema = z.object({
  id: z.coerce.number().refine((id) => provider.leagues.some((l) => l.id === id), "Unsupported league id"),
});

function parseId(req: Request, res: Response): number | null {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    sendError(res, 400, "UNSUPPORTED_LEAGUE", parsed.error.issues[0]?.message ?? "Invalid league id");
    return null;
  }
  return parsed.data.id;
}

export async function standings(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    res.json(await provider.getStandings(id));
  } catch (err) {
    next(err);
  }
}

export async function topScorers(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = parseId(req, res);
  if (id === null) return;
  try {
    res.json(await provider.getTopScorers(id));
  } catch (err) {
    next(err);
  }
}
