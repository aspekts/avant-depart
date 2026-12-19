// Static, human-reviewed English translations of the visible French slip text
// for the preloaded Lyon cases. Display-only: the fixture and what the model
// reads stay French and verbatim. No runtime translation service is called.
// Each entry stores the exact French source; a translation is shown only while
// the fixture text still matches it, so an edited slip never shows a stale one.

export type SlipTranslation = { fr: string; en: string };

export type LyonSlipTranslations = {
  returnMateriel?: SlipTranslation;
  returnObservations: SlipTranslation;
  originMateriel?: SlipTranslation;
};

export const LYON_SLIP_TRANSLATIONS: Record<string, LyonSlipTranslations> = {
  "PLAN-2026-0006": {
    returnObservations: {
      fr: "Diag : recharge fluide frigorigène (kg) HS. Changé (FLUID-UNI-149). RAS.",
      en: "Diag: refrigerant charge (kg) out of order. Replaced (FLUID-UNI-149). Nothing to report.",
    },
    originMateriel: { fr: "la vitrine réfrigérée cour", en: "the courtyard refrigerated display case" },
  },
  "PLAN-2026-0087": {
    returnObservations: {
      fr: "compresseur hermétique remplacé réf COMP-INO-100, remise en route, contrôle OK",
      en: "hermetic compressor replaced, ref COMP-INO-100, restarted, check OK",
    },
  },
  "PLAN-2026-0081": {
    returnMateriel: { fr: "le frigo cave", en: "the cellar fridge" },
    returnObservations: {
      fr: "temperature trop haute / alarme -> recharge fluide frigorigene (kg) defectueux. Remplacement FLUID-UNI-170. T° ok apres 40 min.",
      en: "temperature too high / alarm -> refrigerant charge (kg) faulty. Replaced FLUID-UNI-170. Temp ok after 40 min.",
    },
    originMateriel: { fr: "le frigo cave", en: "the cellar fridge" },
  },
  "PLAN-2026-0010": {
    returnObservations: {
      fr: "Diag : regulateur electronique / carte de commande HS. Change (REGUL-INO-100). RAS.",
      en: "Diag: electronic controller / control board out of order. Replaced (REGUL-INO-100). Nothing to report.",
    },
    originMateriel: { fr: "le four cuisine", en: "the kitchen oven" },
  },
  "PLAN-2026-0012": {
    returnMateriel: { fr: "la machine a glace arrière-boutique", en: "the back-room ice machine" },
    returnObservations: {
      fr: "Constat : glaçons mal formés / eau. pompe de vidange HS, remplacé (POMPE-FRI-128). Essais OK.",
      en: "Finding: misshapen ice cubes / water. drain pump out of order, replaced (POMPE-FRI-128). Tests OK.",
    },
  },
  "PLAN-2026-0019": {
    returnMateriel: { fr: "la hotte arrière-boutique", en: "the back-room hood" },
    returnObservations: {
      fr: "moteur d'extraction remplace ref MOTEX-KAL-100, remise en route, contrôle OK",
      en: "extraction motor replaced, ref MOTEX-KAL-100, restarted, check OK",
    },
    originMateriel: { fr: "l'extraction arrière-boutique", en: "the back-room extraction" },
  },
  "PLAN-2026-0093": {
    returnObservations: {
      fr: "CONSTAT : NE DEMARRE PLUS. REGULATEUR ELECTRONIQUE / CARTE DE COMMANDE HS, REMPLACE (REGUL-INO-100). ESSAIS OK.",
      en: "FINDING: NO LONGER STARTS. ELECTRONIC CONTROLLER / CONTROL BOARD OUT OF ORDER, REPLACED (REGUL-INO-100). TESTS OK.",
    },
  },
  "PLAN-2026-0001": {
    returnObservations: {
      fr: "régulateur électronique / carte de commande remplacé réf REGUL-KAL-100, remise en route, contrôle OK",
      en: "electronic controller / control board replaced, ref REGUL-KAL-100, restarted, check OK",
    },
  },
  "PLAN-2026-0031": {
    returnObservations: {
      fr: "Diag : regulateur electronique / carte de commande HS. Change (REGUL-KAL-100). RAS.",
      en: "Diag: electronic controller / control board out of order. Replaced (REGUL-KAL-100). Nothing to report.",
    },
  },
  "PLAN-2026-0038": {
    returnObservations: {
      fr: "générateur de vapeur / résistance four remplacé réf GENVA-KAL-100, remise en route, contrôle OK",
      en: "steam generator / oven heating element replaced, ref GENVA-KAL-100, restarted, check OK",
    },
  },
};

/** English text for a visible French field, only if the source still matches verbatim. */
export function translateSlipField(
  planifId: string,
  field: keyof LyonSlipTranslations,
  frSource: string | null | undefined,
): string | null {
  const t = LYON_SLIP_TRANSLATIONS[planifId]?.[field];
  return t && frSource != null && t.fr === frSource ? t.en : null;
}
