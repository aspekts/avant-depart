#!/usr/bin/env python3
"""
Offline DuckDB artifact generator for Avant Départ.
Reads organizer CSV exports offline (local directory or public repo URLs),
evaluates strict pre-departure review candidates, and writes a compact
sanitized snapshot to src/data/evidence.json.

NEVER run CSV parsing at Next.js runtime and NEVER commit raw CSV exports.

Usage:
  python scripts/generate_evidence.py --data-dir /path/to/kaoly-hackathon-2026/data
"""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

try:
    import duckdb
except ImportError as exc:
    raise SystemExit(
        "duckdb is required only for offline artifact regeneration: pip install duckdb"
    ) from exc


def generate(data_dir: Path, out_path: Path) -> None:
    con = duckdb.connect(":memory:")

    query = f"""
    WITH planif AS (
      SELECT * FROM read_csv_auto('{data_dir.as_posix()}/interventions/interventions_planifiees.csv', header=true)
    ),
    int_idf AS (
      SELECT
        intervention_id,
        equipement_id,
        technicien,
        CAST(debut_intervention AS VARCHAR) AS visit_dt,
        statut,
        resultat,
        symptome_client,
        compte_rendu,
        intervention_origine
      FROM read_csv_auto('{data_dir.as_posix()}/interventions/interventions_idf.csv', header=true)
    ),
    pieces AS (
      SELECT intervention_id, ref_piece
      FROM read_csv_auto('{data_dir.as_posix()}/interventions/pieces_utilisees.csv', header=true)
    ),
    revisites AS (
      SELECT * FROM planif WHERE type = 'revisite'
    ),
    strict_matches AS (
      SELECT
        r.planif_id,
        r.agence,
        r.date_prevue,
        r.creneau_prevu,
        r.client_ref,
        r.client_nom,
        r.equipement_id,
        r.technicien,
        r.priorite,
        r.statut,
        r.piece_attendue,
        r.intervention_origine,
        sub.intervention_id AS subsequent_resolved_id,
        sub.visit_dt AS subsequent_resolved_date,
        sub.technicien AS subsequent_resolved_tech,
        sub.compte_rendu AS subsequent_note
      FROM revisites r
      JOIN int_idf sub
        ON sub.equipement_id = r.equipement_id
       AND sub.intervention_id <> r.intervention_origine
       AND sub.statut = 'terminee'
       AND sub.resultat = 'resolu'
       AND sub.intervention_origine = r.intervention_origine
      JOIN pieces p
        ON p.intervention_id = sub.intervention_id
       AND p.ref_piece = r.piece_attendue
      WHERE r.statut = 'planifiee'
    )
    SELECT * FROM strict_matches
    ORDER BY date_prevue, creneau_prevu, planif_id
    """

    total_revisites = con.execute(
        f"SELECT COUNT(*) FROM read_csv_auto('{data_dir.as_posix()}/interventions/interventions_planifiees.csv', header=true) WHERE type = 'revisite'"
    ).fetchone()[0]

    strict_rows = con.execute(query).fetchall()
    cols = [d[0] for d in con.description]
    records = [dict(zip(cols, row)) for row in strict_rows]

    summary = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceRepo": "https://github.com/abhinxx/kaoly-hackathon-2026",
        "totalRevisites": int(total_revisites),
        "strictReviewCandidates": len(records),
        "strictMatchesPreview": records[:25],
    }

    out_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"Wrote {len(records)} strict review candidates (out of {total_revisites} revisites) to {out_path}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument(
        "--out",
        default=Path("src/data/evidence-generated.json"),
        type=Path,
    )
    args = parser.parse_args()
    generate(args.data_dir, args.out)
