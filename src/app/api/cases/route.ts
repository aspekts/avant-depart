import { NextRequest, NextResponse } from "next/server";
import { isValidSessionId } from "@/lib/session";
import { listSessionData, resetSession } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get("sessionId");
  if (!isValidSessionId(sessionId)) {
    return NextResponse.json(
      {
        error: "INVALID_SESSION",
        messageFr: "Identifiant de session de démonstration manquant ou invalide.",
      },
      { status: 400 },
    );
  }

  try {
    const payload = await listSessionData(sessionId);
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    console.error("GET /api/cases error:", err);
    return NextResponse.json(
      {
        error: "STORE_ERROR",
        messageFr: "Impossible de charger les dossiers de cette session.",
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { sessionId?: string; reset?: boolean };
    if (!isValidSessionId(body.sessionId)) {
      return NextResponse.json(
        {
          error: "INVALID_SESSION",
          messageFr: "Identifiant de session invalide.",
        },
        { status: 400 },
      );
    }
    if (body.reset) {
      await resetSession(body.sessionId);
    }
    const payload = await listSessionData(body.sessionId);
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    console.error("POST /api/cases error:", err);
    return NextResponse.json(
      {
        error: "STORE_ERROR",
        messageFr: "Échec de la réinitialisation de session.",
      },
      { status: 500 },
    );
  }
}
