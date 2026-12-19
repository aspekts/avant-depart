import { NextRequest, NextResponse } from "next/server";
import lyonEvidence from "@/data/lyon-evidence.json";
import {
  assessLyonEvidenceWithAnthropic,
  evaluateLyonShortlist,
  isAnthropicConfigured,
} from "@/lib/lyon-reader";

export const dynamic = "force-dynamic";

// Simple in-memory rate limiter (bounded requests per minute)
const requestTimestamps: number[] = [];
const MAX_REQ_PER_MIN = 12;

function isRateLimited(): boolean {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > 60_000) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= MAX_REQ_PER_MIN) return true;
  requestTimestamps.push(now);
  return false;
}

export async function GET() {
  return NextResponse.json(
    {
      evidence: lyonEvidence,
      shortlist: evaluateLyonShortlist(lyonEvidence.case),
      anthropicConfigured: isAnthropicConfigured(),
      authorizesScheduleWrite: false,
    },
    { status: 200 },
  );
}

export async function POST(req: NextRequest) {
  if (isRateLimited()) {
    return NextResponse.json(
      {
        error: "RATE_LIMITED",
        reasonFr: "Trop de demandes de lecture sur la dernière minute. Réessayez dans quelques secondes.",
      },
      { status: 429 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    sourceMateriel?: string;
    sourceObservations?: string;
  };

  // Bound input length if custom test excerpt is supplied
  const sourceMateriel =
    typeof body.sourceMateriel === "string" && body.sourceMateriel.trim().length > 0
      ? body.sourceMateriel.trim().slice(0, 240)
      : undefined;
  const sourceObservations =
    typeof body.sourceObservations === "string" && body.sourceObservations.trim().length > 0
      ? body.sourceObservations.trim().slice(0, 500)
      : undefined;

  const assessment = await assessLyonEvidenceWithAnthropic({
    sourceMateriel,
    sourceObservations,
  });

  return NextResponse.json(
    {
      assessment,
      shortlist: evaluateLyonShortlist(lyonEvidence.case),
      anthropicConfigured: isAnthropicConfigured(),
    },
    { status: 200 },
  );
}
