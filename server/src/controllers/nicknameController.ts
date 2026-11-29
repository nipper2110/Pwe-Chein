import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { checkNickname } from "../services/nickname/rules.js";
import { changeNickname, ensureNickname, type NicknameState } from "../services/nickname/store.js";
import { sendError } from "../utils/httpError.js";

// 300 is only a size guard; the real length rule is in checkNickname (it counts characters properly, after removing
// invisible ones).
const bodySchema = z.object({ nickname: z.string().max(300) }).strict();

const toJson = (state: NicknameState) => ({ nickname: state.nickname, canChangeAt: state.canChangeAt?.toISOString() ?? null });

/** GET /api/auth/nickname - the public name (a generated one is created the first time). */
export async function getNickname(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const state = await ensureNickname(req.userId as string);
    if (!state) return sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
    res.json(toJson(state));
  } catch (err) {
    next(err);
  }
}

/** PUT /api/auth/nickname  { nickname } */
export async function putNickname(req: Request, res: Response, next: NextFunction): Promise<void> {
  const invalid = (code: string) => sendError(res, 400, "INVALID_NICKNAME", code, { fields: { nickname: code } });
  const body = bodySchema.safeParse(req.body);
  if (!body.success) return invalid("nickname_length");
  const checked = checkNickname(body.data.nickname);
  if (!checked.ok) return invalid(checked.problem);

  try {
    const result = await changeNickname(req.userId as string, checked.nickname);
    if (result.ok) {
      res.json(toJson(result.state));
      return;
    }
    if (result.reason === "taken") {
      return sendError(res, 409, "NICKNAME_TAKEN", "This nickname is already used", { fields: { nickname: "nickname_taken" } });
    }
    if (result.reason === "cooldown") {
      return sendError(res, 409, "NICKNAME_COOLDOWN", "You can change your nickname once every 7 days", {
        canChangeAt: result.canChangeAt.toISOString(),
      });
    }
    sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
  } catch (err) {
    next(err);
  }
}
