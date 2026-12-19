import { NextRequest, NextResponse } from "next/server";
import type { ContinuiteAction } from "@/lib/continuite-engine";
import {
  getContinuiteSession,
  mutateContinuiteSession,
  resetContinuiteSession,
} from "@/lib/continuite-store";
import { isValidSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";

const ALLOWED_ACTIONS = new Set<ContinuiteAction>([
  "release_0045",
  "recurrence_0045",
  "confirm_part_in_van",
  "remove_part_from_van",
  "set_arrival_feasible",
  "set_arrival_infeasible",
  "accept_tuesday_offer",
]);

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get("sessionId");
  if (!isValidSessionId(sessionId)) {
    return NextResponse.json(
      {
        error: "INVALID_SESSION",
        reasonFr: "Identifiant de session invalide.",
      },
      { status: 400 },
    );
  }

  try {
    const data = await getContinuiteSession(sessionId);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("GET /api/continuite error:", err);
    return NextResponse.json(
      {
        error: "STORE_ERROR",
        reasonFr: "Impossible de charger le dossier Sushi Kumo.",
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      sessionId?: string;
      reset?: boolean;
      action?: ContinuiteAction;
      expectedVersion?: number;
      note?: string;
    };

    if (!isValidSessionId(body.sessionId)) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_SESSION",
          reasonFr: "Identifiant de session invalide.",
        },
        { status: 400 },
      );
    }

    if (body.reset) {
      await resetContinuiteSession(body.sessionId);
      const fresh = await getContinuiteSession(body.sessionId);
      return NextResponse.json({ ok: true, ...fresh }, { status: 200 });
    }

    if (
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
          reasonFr: "Action ou version attendue invalide.",
        },
        { status: 400 },
      );
    }

    const result = await mutateContinuiteSession({
      sessionId: body.sessionId,
      action: body.action,
      expectedVersion: body.expectedVersion,
      note: body.note,
    });

    return NextResponse.json(result, { status: result.httpStatus });
  } catch (err) {
    console.error("POST /api/continuite error:", err);
    return NextResponse.json(
      {
        ok: false,
        code: "SERVER_ERROR",
        reasonFr: "Erreur réseau ou serveur : votre rendez-vous de samedi reste inchangé.",
      },
      { status: 500 },
    );
  }
}
