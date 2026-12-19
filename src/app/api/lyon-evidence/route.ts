import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_LYON_PLANIF_ID,
  assessLyonEvidenceWithAnthropic,
  decideLyonReview,
  evaluateLyonShortlist,
  getLyonCase,
  isAnthropicConfigured,
  lyonCaseSummaries,
  parseLyonReadRequest,
} from "@/lib/lyon-reader";

export const dynamic = "force-dynamic";

// Simple in-memory rate limiter (bounded model reads per minute)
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

/** Every response is read-only: no schedule write, cancellation or slot release. */
function sealed(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(
    { ...body, readOnly: true, authorizesScheduleWrite: false },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(req: NextRequest) {
  const requested = req.nextUrl.searchParams.get("planifId");
  const lyonCase = getLyonCase(requested ?? DEFAULT_LYON_PLANIF_ID);
  if (!lyonCase) {
    return sealed(
      {
        error: "UNKNOWN_CASE",
        reasonFr: "Dossier inconnu : il ne figure pas parmi les candidats Lyon de l'export.",
        reasonEn: "Unknown case: it is not one of the Lyon candidates in the export.",
      },
      404,
    );
  }
  return sealed({
    case: lyonCase,
    cases: lyonCaseSummaries(),
    shortlist: evaluateLyonShortlist(lyonCase),
    review: decideLyonReview(lyonCase),
    anthropicConfigured: isAnthropicConfigured(),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = parseLyonReadRequest(body);
  if (!parsed.ok) {
    return sealed(
      { error: parsed.error, reasonFr: parsed.reasonFr, reasonEn: parsed.reasonEn },
      parsed.status,
    );
  }

  if (isRateLimited()) {
    return sealed(
      {
        error: "RATE_LIMITED",
        reasonFr: "Trop de demandes de lecture sur la dernière minute. Réessayez dans quelques secondes.",
        reasonEn: "Too many read requests in the last minute. Try again in a few seconds.",
      },
      429,
    );
  }

  const lyonCase = parsed.lyonCase;
  const assessment = await assessLyonEvidenceWithAnthropic(lyonCase);
  return sealed({
    planifId: lyonCase.planifId,
    assessment,
    shortlist: evaluateLyonShortlist(lyonCase),
    review: decideLyonReview(lyonCase, assessment),
    anthropicConfigured: isAnthropicConfigured(),
  });
}
