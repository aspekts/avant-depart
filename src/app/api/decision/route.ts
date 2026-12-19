import { NextRequest, NextResponse } from "next/server";
import { isValidSessionId } from "@/lib/session";
import { applyDecision } from "@/lib/store";
import type { ActorRole, DecisionAction } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_ACTORS = new Set<ActorRole>(["technicien", "dispatch"]);
const ALLOWED_ACTIONS = new Set<DecisionAction>([
  "signal_recurrence",
  "signal_uncertainty",
  "propose_release",
  "dispatcher_approve_release",
  "dispatcher_keep",
]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      sessionId?: string;
      caseId?: string;
      actor?: ActorRole;
      action?: DecisionAction;
      expectedVersion?: number;
      note?: string;
    };

    if (!isValidSessionId(body.sessionId)) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_SESSION",
          reasonFr: "Session invalide ou absente.",
        },
        { status: 400 },
      );
    }

    if (
      typeof body.caseId !== "string" ||
      !body.caseId.trim() ||
      !body.actor ||
      !ALLOWED_ACTORS.has(body.actor) ||
      !body.action ||
      !ALLOWED_ACTIONS.has(body.action) ||
      typeof body.expectedVersion !== "number" ||
      !Number.isInteger(body.expectedVersion) ||
      body.expectedVersion < 1
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          reasonFr: "Paramètres de décision incomplets ou invalides.",
        },
        { status: 400 },
      );
    }

    const result = await applyDecision({
      sessionId: body.sessionId,
      caseId: body.caseId,
      actor: body.actor,
      action: body.action,
      expectedVersion: body.expectedVersion,
      note: body.note,
    });

    return NextResponse.json(result, { status: result.httpStatus });
  } catch (err) {
    console.error("POST /api/decision error:", err);
    return NextResponse.json(
      {
        ok: false,
        code: "SERVER_ERROR",
        reasonFr: "Erreur serveur lors de l'enregistrement de la décision.",
      },
      { status: 500 },
    );
  }
}
