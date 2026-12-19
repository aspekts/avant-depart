import { NextRequest, NextResponse } from "next/server";
import { suggestFrenchIntent } from "@/lib/intent";
import { getEvidenceBundle } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Read-only French intent helper.
 * Returns a structured suggestion (deterministic rules or optional gpt-5.4-mini).
 * NEVER writes to DB and NEVER authorizes a slot release.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      caseId?: string;
      text?: string;
    };

    const text = typeof body.text === "string" ? body.text : "";
    const bundle = getEvidenceBundle();
    const rec = bundle.cases.find((c) => c.caseId === body.caseId);
    const hasStrictProof = Boolean(rec?.hasStrictProof);

    const suggestion = await suggestFrenchIntent(text, hasStrictProof);
    return NextResponse.json(suggestion, { status: 200 });
  } catch (err) {
    console.error("POST /api/intent error:", err);
    return NextResponse.json(
      {
        suggestedAction: "signal_uncertainty",
        labelFr: "Incertitude → Vérifier et maintenir",
        rationaleFr: "Erreur d'analyse : maintien par sécurité.",
        confidence: "faible",
        source: "rules",
        authorizesWrite: false,
      },
      { status: 200 },
    );
  }
}
