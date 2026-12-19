export type Source0045Status = "review_and_keep" | "recurrence_keep" | "released";
export type PartStockStatus = "unconfirmed" | "confirmed_in_van" | "missing_removed";
export type TuesdayOfferStatus =
  | "unavailable"
  | "offered"
  | "confirmed"
  | "invalidated";
export type SaturdayStatus = "preserved" | "replaced_by_confirmed_tuesday";

export type ContinuiteAction =
  | "release_0045"
  | "recurrence_0045"
  | "confirm_part_in_van"
  | "remove_part_from_van"
  | "set_arrival_feasible"
  | "set_arrival_infeasible"
  | "accept_tuesday_offer";

export interface ContinuiteState {
  sessionId: string;
  version: number;
  source0045Status: Source0045Status;
  partStatus: PartStockStatus;
  arrivalFeasible: boolean;
  tuesdayOfferStatus: TuesdayOfferStatus;
  saturdayStatus: SaturdayStatus;
  lastActor: "technicien" | "dispatch" | "client" | "systeme";
  lastNoteFr: string;
  updatedAt: string;
}

export interface OfferEligibility {
  canOfferTuesday: boolean;
  refusalReasonsFr: string[];
}

export interface ContinuiteTransitionResult {
  allowed: boolean;
  httpStatus: number;
  code:
    | "OK"
    | "RECURRENCE_BLOCKS_RELEASE"
    | "OFFER_UNAVAILABLE"
    | "DUPLICATE_RESERVATION"
    | "INVALID_ACTION";
  reasonFr: string;
  nextState: ContinuiteState;
  eligibility: OfferEligibility;
}

export function createInitialContinuiteState(sessionId: string): ContinuiteState {
  return {
    sessionId,
    version: 1,
    source0045Status: "review_and_keep",
    partStatus: "unconfirmed",
    arrivalFeasible: true,
    tuesdayOfferStatus: "unavailable",
    saturdayStatus: "preserved",
    lastActor: "systeme",
    lastNoteFr:
      "Samedi 5 déc. (15h30–17h30) est maintenu. Libération de PLAN-2026-0045 et confirmation physique de REGUL-VUL-107 requises avant toute proposition mardi.",
    updatedAt: new Date().toISOString(),
  };
}

export function evaluateEligibility(state: ContinuiteState): OfferEligibility {
  const reasons: string[] = [];

  if (state.source0045Status === "recurrence_keep") {
    reasons.push(
      "Récidive signalée sur PLAN-2026-0045 : Émilie Breton (E064) reste maintenue mardi 13h30–15h30.",
    );
  } else if (state.source0045Status !== "released") {
    reasons.push(
      "PLAN-2026-0045 doit d'abord être libéré explicitement par le dispatch pour libérer E064.",
    );
  }

  if (state.partStatus === "missing_removed") {
    reasons.push(
      "Pièce REGUL-VUL-107 absente ou retirée du camion E064 (stock dépôt Gennevilliers = 0, Vénissieux = 0) : proposition mardi refusée.",
    );
  } else if (state.partStatus !== "confirmed_in_van") {
    reasons.push(
      "Confirmation physique de REGUL-VUL-107 dans le camion E064 requise (stock théorique = 1 non suffisant).",
    );
  }

  if (!state.arrivalFeasible) {
    reasons.push(
      "Arrivée mardi 13h30–15h30 à Nanterre (92000) jugée non faisable : proposition mardi bloquée.",
    );
  }

  return {
    canOfferTuesday: reasons.length === 0,
    refusalReasonsFr: reasons,
  };
}

/**
 * Pure deterministic transition engine for Sushi Kumo Continuité.
 * - Preserves Saturday until a confirmed Tuesday replacement exists.
 * - Removing the part or reporting recurrence immediately invalidates Tuesday and restores Saturday.
 * - Rejects duplicate reservations cleanly.
 * - Never claims a guaranteed fix or that the historical visit moved.
 */
export function applyContinuiteAction(
  current: ContinuiteState,
  action: ContinuiteAction,
  note?: string,
): ContinuiteTransitionResult {
  const now = new Date().toISOString();
  const cleanNote = (note ?? "").trim().slice(0, 240);

  const next: ContinuiteState = {
    ...current,
    version: current.version + 1,
    updatedAt: now,
  };

  if (action === "release_0045") {
    if (current.source0045Status === "recurrence_keep") {
      return {
        allowed: false,
        httpStatus: 422,
        code: "RECURRENCE_BLOCKS_RELEASE",
        reasonFr:
          "Refus : une récidive a été signalée sur PLAN-2026-0045. Le déplacement de E064 doit rester maintenu.",
        nextState: current,
        eligibility: evaluateEligibility(current),
      };
    }
    next.source0045Status = "released";
    next.lastActor = "dispatch";
    const elig = evaluateEligibility(next);
    next.tuesdayOfferStatus = elig.canOfferTuesday ? "offered" : "unavailable";
    next.saturdayStatus = "preserved";
    next.lastNoteFr =
      cleanNote ||
      (elig.canOfferTuesday
        ? "PLAN-2026-0045 libéré : toutes les conditions sont réunies, proposition conditionnelle mardi 13h30–15h30 prête (samedi toujours maintenu)."
        : "PLAN-2026-0045 libéré explicitement : en attente des autres conditions avant de proposer mardi.");
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: elig,
    };
  }

  if (action === "recurrence_0045") {
    const wasActive =
      current.tuesdayOfferStatus === "offered" ||
      current.tuesdayOfferStatus === "confirmed";
    next.source0045Status = "recurrence_keep";
    next.tuesdayOfferStatus = wasActive ? "invalidated" : "unavailable";
    next.saturdayStatus = "preserved";
    next.lastActor = "technicien";
    next.lastNoteFr =
      cleanNote ||
      "Récidive signalée sur PLAN-2026-0045 : E064 reste engagée. Toute offre mardi est invalidée et samedi 5 déc. reste maintenu.";
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: evaluateEligibility(next),
    };
  }

  if (action === "confirm_part_in_van") {
    next.partStatus = "confirmed_in_van";
    next.lastActor = "technicien";
    const elig = evaluateEligibility(next);
    next.tuesdayOfferStatus =
      current.tuesdayOfferStatus === "confirmed" && elig.canOfferTuesday
        ? "confirmed"
        : elig.canOfferTuesday
          ? "offered"
          : "unavailable";
    next.saturdayStatus =
      next.tuesdayOfferStatus === "confirmed"
        ? "replaced_by_confirmed_tuesday"
        : "preserved";
    next.lastNoteFr =
      cleanNote ||
      (elig.canOfferTuesday
        ? "Pièce REGUL-VUL-107 confirmée physiquement dans le camion E064 : offre conditionnelle mardi 13h30–15h30 disponible (samedi maintenu tant que non accepté)."
        : "Pièce REGUL-VUL-107 confirmée en main par E064.");
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: elig,
    };
  }

  if (action === "remove_part_from_van") {
    const wasActive =
      current.tuesdayOfferStatus === "offered" ||
      current.tuesdayOfferStatus === "confirmed";
    next.partStatus = "missing_removed";
    next.tuesdayOfferStatus = wasActive ? "invalidated" : "unavailable";
    next.saturdayStatus = "preserved";
    next.lastActor = "technicien";
    next.lastNoteFr =
      cleanNote ||
      "Pièce REGUL-VUL-107 retirée / absente du camion E064 : proposition mardi immédiatement invalidée. Le rendez-vous de samedi 5 déc. (15h30–17h30) reste garanti.";
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: evaluateEligibility(next),
    };
  }

  if (action === "set_arrival_feasible") {
    next.arrivalFeasible = true;
    next.lastActor = "dispatch";
    const elig = evaluateEligibility(next);
    next.tuesdayOfferStatus = elig.canOfferTuesday ? "offered" : "unavailable";
    next.saturdayStatus = "preserved";
    next.lastNoteFr =
      cleanNote || "Faisabilité d'arrivée mardi 13h30–15h30 à Nanterre confirmée.";
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: elig,
    };
  }

  if (action === "set_arrival_infeasible") {
    const wasActive =
      current.tuesdayOfferStatus === "offered" ||
      current.tuesdayOfferStatus === "confirmed";
    next.arrivalFeasible = false;
    next.tuesdayOfferStatus = wasActive ? "invalidated" : "unavailable";
    next.saturdayStatus = "preserved";
    next.lastActor = "dispatch";
    next.lastNoteFr =
      cleanNote ||
      "Arrivée mardi 13h30–15h30 à Nanterre non faisable : offre mardi bloquée, samedi 5 déc. maintenu.";
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: evaluateEligibility(next),
    };
  }

  if (action === "accept_tuesday_offer") {
    if (current.tuesdayOfferStatus === "confirmed") {
      return {
        allowed: false,
        httpStatus: 422,
        code: "DUPLICATE_RESERVATION",
        reasonFr:
          "Refus : le créneau de mardi 1er déc. (13h30–15h30) est déjà confirmé pour cette session (réservation en double bloquée).",
        nextState: current,
        eligibility: evaluateEligibility(current),
      };
    }

    const elig = evaluateEligibility(current);
    if (!elig.canOfferTuesday || current.tuesdayOfferStatus !== "offered") {
      return {
        allowed: false,
        httpStatus: 422,
        code: "OFFER_UNAVAILABLE",
        reasonFr: `Refus honnête : le créneau de mardi ne peut pas être réservé. ${elig.refusalReasonsFr[0] ?? "Conditions incomplètes."} Votre créneau de samedi 5 déc. (15h30–17h30) reste maintenu.`,
        nextState: current,
        eligibility: elig,
      };
    }

    next.tuesdayOfferStatus = "confirmed";
    next.saturdayStatus = "replaced_by_confirmed_tuesday";
    next.lastActor = "client";
    next.lastNoteFr =
      cleanNote ||
      "Créneau conditionnel de mardi 1er déc. (13h30–15h30) accepté en bac à sable (sans garantie de réparation immédiate, aucune modification du dossier historique).";
    return {
      allowed: true,
      httpStatus: 200,
      code: "OK",
      reasonFr: next.lastNoteFr,
      nextState: next,
      eligibility: elig,
    };
  }

  return {
    allowed: false,
    httpStatus: 400,
    code: "INVALID_ACTION",
    reasonFr: "Action Continuité non reconnue.",
    nextState: current,
    eligibility: evaluateEligibility(current),
  };
}
