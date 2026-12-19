import type { ActorRole, CaseStatus, DecisionAction } from "./types";

export interface DecisionInput {
  currentStatus: CaseStatus;
  hasStrictProof: boolean;
  actor: ActorRole;
  action: DecisionAction;
}

export interface DecisionResult {
  allowed: boolean;
  nextStatus: CaseStatus;
  reasonFr: string;
  code:
    | "OK"
    | "ROLE_FORBIDDEN"
    | "STRICT_PROOF_REQUIRED"
    | "APPROVAL_REQUIRES_PROPOSAL";
}

/**
 * Pure deterministic decision policy for Avant Départ.
 * - Recurrence -> keep (always overrides to maintain the scheduled journey)
 * - Uncertainty / missing strict proof -> review_and_keep
 * - Confirmed resolved with strict proof -> release_proposed (never directly released)
 * - ONLY explicit dispatcher approval on a release_proposed case with strict proof -> released
 */
export function evaluateDecision(input: DecisionInput): DecisionResult {
  const { currentStatus, hasStrictProof, actor, action } = input;

  if (action === "signal_recurrence") {
    if (actor !== "technicien" && actor !== "dispatch") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr: "Rôle non autorisé pour signaler une récidive.",
        code: "ROLE_FORBIDDEN",
      };
    }
    return {
      allowed: true,
      nextStatus: "keep",
      reasonFr: "Récidive signalée : déplacement maintenu par sécurité.",
      code: "OK",
    };
  }

  if (action === "signal_uncertainty") {
    if (actor !== "technicien" && actor !== "dispatch") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr: "Rôle non autorisé pour marquer un doute.",
        code: "ROLE_FORBIDDEN",
      };
    }
    return {
      allowed: true,
      nextStatus: "review_and_keep",
      reasonFr:
        "Incertitude ou vérification nécessaire : créneau conservé en attente d'arbitrage.",
      code: "OK",
    };
  }

  if (action === "propose_release") {
    if (actor !== "technicien") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr: "Seul le technicien peut proposer une libération terrain.",
        code: "ROLE_FORBIDDEN",
      };
    }
    if (!hasStrictProof) {
      return {
        allowed: false,
        nextStatus: "review_and_keep",
        reasonFr:
          "Refus : aucune preuve stricte (intervention résolue + même pièce posée). Le déplacement reste maintenu.",
        code: "STRICT_PROOF_REQUIRED",
      };
    }
    return {
      allowed: true,
      nextStatus: "release_proposed",
      reasonFr:
        "Résolution confirmée avec preuve stricte : libération proposée au dispatch (validation humaine requise).",
      code: "OK",
    };
  }

  if (action === "dispatcher_approve_release") {
    if (actor !== "dispatch") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr:
          "Refus : seule une validation explicite du dispatch peut libérer le créneau bac à sable.",
        code: "ROLE_FORBIDDEN",
      };
    }
    if (!hasStrictProof) {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr:
          "Refus : libération impossible sans preuve stricte vérifiée.",
        code: "STRICT_PROOF_REQUIRED",
      };
    }
    if (currentStatus !== "release_proposed") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr:
          "Refus : le dossier doit d'abord être en statut « Libération proposée » avant validation.",
        code: "APPROVAL_REQUIRES_PROPOSAL",
      };
    }
    return {
      allowed: true,
      nextStatus: "released",
      reasonFr:
        "Validation explicite du dispatch enregistrée : créneau libéré en bac à sable.",
      code: "OK",
    };
  }

  if (action === "dispatcher_keep") {
    if (actor !== "dispatch") {
      return {
        allowed: false,
        nextStatus: currentStatus,
        reasonFr: "Seul le dispatch peut forcer le maintien définitif.",
        code: "ROLE_FORBIDDEN",
      };
    }
    return {
      allowed: true,
      nextStatus: "keep",
      reasonFr: "Arbitrage dispatch : déplacement maintenu.",
      code: "OK",
    };
  }

  return {
    allowed: false,
    nextStatus: currentStatus,
    reasonFr: "Action non reconnue.",
    code: "ROLE_FORBIDDEN",
  };
}
