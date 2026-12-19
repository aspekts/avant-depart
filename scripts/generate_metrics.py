#!/usr/bin/env python3
"""
Offline DuckDB metrics generator for Screen D « Promesses à rattraper ».
Reads the raw organizer CSV exports (Paris and Lyon), computes every field
validated by src/lib/metrics-adapter.ts, and writes public/metrics.json.

Definitions and caveats: docs/metrics.md.
NEVER run CSV parsing at Next.js runtime and NEVER commit raw CSV exports.

Usage:
  python scripts/generate_metrics.py --data-dir ../kaoly-data/data
"""

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

try:
    import duckdb
except ImportError as exc:
    raise SystemExit(
        "duckdb is required only for offline artifact regeneration: pip install duckdb"
    ) from exc

# table name -> (path, delimiter). Lyon exports use ";" and a UTF-8 BOM (stripped by DuckDB).
SOURCES = {
    "planif": ("interventions/interventions_planifiees.csv", ","),
    "int_idf": ("interventions/interventions_idf.csv", ","),
    "int_lyon": ("interventions/interventions_lyon.csv", ";"),
    "pieces": ("interventions/pieces_utilisees.csv", ","),
    "contrats": ("contrats/contrats_maintenance.csv", ","),
    "parc": ("parc/parc_equipements.csv", ","),
    "stock_vehicules": ("stock/stock_vehicules.csv", ","),
    "salaries": ("rh/salaries.csv", ","),
}

LYON = "Vénissieux"

# Working-hours variant of the Premium rate: Mon-Fri 08:00-18:00, public holidays not excluded.
WORK_START, WORK_END = time(8), time(18)

# Calendar hours. Rows whose visit starts before the request (h < 0) are kept in the
# published rate; the rate without them is printed as a sensitivity check.
PREMIUM_SQL = """
SELECT CAST(i.date_demande AS TIMESTAMP), CAST(i.debut_intervention AS TIMESTAMP)
FROM int_idf i
JOIN contrats c ON c.contrat_id = i.contrat_id
WHERE i.type = 'depannage' AND i.priorite = 'P1' AND i.statut = 'terminee'
  AND c.formule = 'Premium'
"""

# Planned returns whose fault is already recorded as fixed with the expected part.
# 'strict': the repair visit points to the same original job.
# 'non_rattache': same machine and part, after the original visit, but no link recorded.
# 'lyon': same evidence in the Lyon job sheets, which have no original-job column.
RESOLVED_SQL = """
CREATE TABLE resolved AS
SELECT r.planif_id, s.intervention_id AS visit_id,
       CAST(s.debut_intervention AS DATE) AS visit_date,
       CASE WHEN s.intervention_origine = r.intervention_origine
            THEN 'strict' ELSE 'non_rattache' END AS kind
FROM planif r
JOIN int_idf o ON o.intervention_id = r.intervention_origine
JOIN int_idf s ON s.equipement_id = r.equipement_id
  AND s.intervention_id <> r.intervention_origine
  AND s.statut = 'terminee' AND s.resultat = 'resolu'
  AND CAST(s.debut_intervention AS TIMESTAMP) >= CAST(o.debut_intervention AS TIMESTAMP)
  AND CAST(s.debut_intervention AS DATE) < CAST(r.date_prevue AS DATE)
JOIN pieces p ON p.intervention_id = s.intervention_id AND p.ref_piece = r.piece_attendue
WHERE r.type = 'revisite'
UNION
SELECT r.planif_id, s.bon, s.d, 'lyon'
FROM planif r
JOIN lyon o ON o.bon = r.intervention_origine
JOIN lyon s ON s.materiel = r.equipement_id AND s.bon <> o.bon
  AND s.etat = 'TERMINEE' AND s.resultat = 'resolu'
  AND s.d >= o.d AND s.d < CAST(r.date_prevue AS DATE)
JOIN pieces p ON p.intervention_id = s.bon AND p.ref_piece = r.piece_attendue
WHERE r.type = 'revisite'
"""

# Lyon dates mix dd/mm/yy and dd/mm/yyyy; try %y first, since %Y would read "26" as year 26.
LYON_SQL = """
CREATE TABLE lyon AS
SELECT "N° bon" AS bon, "Matériel" AS materiel, "Etat" AS etat, "Résultat" AS resultat,
       CAST(try_strptime("Date interv", ['%d/%m/%y', '%d/%m/%Y']) AS DATE) AS d
FROM int_lyon
"""

GHOST_SQL = """
SELECT COUNT(*), COUNT(*) FILTER (NOT clash)
FROM (
  SELECT EXISTS (
    SELECT 1 FROM planif o
    WHERE o.planif_id <> r.planif_id AND o.technicien = r.technicien
      AND o.date_prevue = r.date_prevue AND o.creneau_prevu = r.creneau_prevu
  ) AS clash
  FROM planif r
  WHERE r.planif_id IN (SELECT planif_id FROM resolved WHERE kind = 'strict')
)
"""

# Van stock per technician and part; a few parts are split over two rows.
VANS_SQL = """
CREATE TABLE vans AS
SELECT v.technicien, v.ref, s.site,
       CAST(SUM(CAST(v.quantite AS INTEGER)) AS INTEGER) AS qty,
       CAST(SUM(CAST(v.quantite_cible_kit AS INTEGER)) AS INTEGER) AS target
FROM stock_vehicules v
LEFT JOIN salaries s ON s.matricule = v.technicien
GROUP BY ALL
HAVING qty > 0
"""

# One row per waiting job, with the best van lead: same agency first, then largest
# surplus over the kit target, then lowest employee ID.
CASES_SQL = """
SELECT
  w.planif_id, w.agence, w.priorite, w.client_nom, w.piece_attendue,
  w.technicien, v.technicien AS van_tech, v.site AS van_site, v.qty AS van_qty,
  COUNT(*) OVER (PARTITION BY w.planif_id) AS n_vans,
  c.formule, c.statut AS contrat_statut,
  r.visit_id, r.visit_date, r.kind
FROM planif w
JOIN vans v ON v.ref = w.piece_attendue AND v.technicien <> w.technicien
LEFT JOIN parc e ON e.equipement_id = w.equipement_id
LEFT JOIN contrats c ON c.contrat_id = e.contrat_id
LEFT JOIN (
  SELECT * FROM resolved
  QUALIFY ROW_NUMBER() OVER (PARTITION BY planif_id ORDER BY kind = 'strict' DESC, visit_date, visit_id) = 1
) r ON r.planif_id = w.planif_id
WHERE w.statut = 'en_attente_piece'
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY w.planif_id
  ORDER BY v.site IS NOT DISTINCT FROM w.agence DESC, v.qty - v.target DESC, v.technicien
) = 1
ORDER BY w.agence, w.priorite, w.planif_id
"""


def working_time(start: datetime, end: datetime) -> timedelta:
    """Time between two timestamps that falls within Mon-Fri opening hours."""
    total, day = timedelta(), start.date()
    while day <= end.date():
        if day.weekday() < 5:
            opened = max(start, datetime.combine(day, WORK_START))
            closed = min(end, datetime.combine(day, WORK_END))
            total += max(closed - opened, timedelta())
        day += timedelta(days=1)
    return total


def deliverable_plan_ids(rows: list, vans: list) -> list:
    """
    Waiting jobs that still need a visit and can each be given their own physical part
    from another technician's van at the same branch. Jobs are served by priority, then
    plan_id; every unit in a van is allocated once.
    """
    stock = {(v["technicien"], v["ref"]): v["qty"] for v in vans}
    served = []
    for row in sorted(rows, key=lambda r: (r["priorite"], r["planif_id"])):
        if row["kind"]:  # fault already recorded as fixed
            continue
        for v in sorted(vans, key=lambda v: (v["target"] - v["qty"], v["technicien"])):
            key = (v["technicien"], v["ref"])
            if (
                v["ref"] == row["piece_attendue"]
                and v["site"] == row["agence"]
                and v["technicien"] != row["technicien"]
                and stock[key] > 0
            ):
                stock[key] -= 1
                served.append(row["planif_id"])
                break
    return sorted(served)


def fetch_dicts(con, sql: str) -> list:
    result = con.execute(sql)
    cols = [d[0] for d in result.description]
    return [dict(zip(cols, row)) for row in result.fetchall()]


def tier_of(row: dict) -> str:
    """Active contract covering the machine, otherwise 'hors contrat'."""
    return row["formule"] if row["contrat_statut"] == "actif" else "hors contrat"


def status_reason(row: dict, jobs_for_lead: int) -> str:
    part, van, qty = row["piece_attendue"], row["van_tech"], row["van_qty"]
    out = [
        f"Pièce {part} inscrite au stock du camion {van} ({qty} unité{'s' if qty > 1 else ''}), "
        "à confirmer physiquement avant toute proposition."
    ]
    if row["agence"] == LYON:
        out.append(
            "Lyon : vérification manuelle, les retours n’y sont pas rattachés de façon fiable "
            "à l’intervention d’origine."
        )
    if row["kind"]:
        link = "" if row["kind"] == "strict" else ", sans lien enregistré avec l’intervention d’origine"
        out.append(
            f"Panne déjà notée résolue le {row['visit_date']:%d/%m/%Y} avec cette pièce "
            f"({row['visit_id']}{link}) : vérifier si la visite est encore utile."
        )
    if row["van_site"] != row["agence"]:
        out.append(
            f"Ce camion dépend de l’agence de {row['van_site'] or 'site inconnu'} : "
            "transfert entre agences à prévoir."
        )
    if jobs_for_lead > qty:
        out.append(f"{jobs_for_lead} dossiers en attente visent cette même pièce : arbitrage nécessaire.")
    others = row["n_vans"] - 1
    if others == 1:
        out.append("Un autre camion en a aussi en stock.")
    elif others > 1:
        out.append(f"{others} autres camions en ont aussi en stock.")
    if row["formule"] and row["contrat_statut"] != "actif":
        out.append(f"Contrat {row['formule']} {row['contrat_statut']}.")
    return " ".join(out)


def validate(metrics: dict) -> None:
    """Refuse to write a file the app would reject or that contradicts itself."""
    cases = metrics["cases"]
    if len(cases) != metrics["waiting_parts_in_other_van"]:
        raise SystemExit("waiting_parts_in_other_van does not match the cases list")
    if len({c["plan_id"] for c in cases}) != len(cases):
        raise SystemExit("duplicate plan_id in cases")
    for case in cases:
        empty = [k for k, v in case.items() if not (isinstance(v, str) and v.strip())]
        if empty:
            raise SystemExit(f"{case['plan_id']}: empty field(s) {empty}")
    if not (
        metrics["deliverable_promises"] <= metrics["waiting_parts_in_other_van"]
        and metrics["ghost_returns_total"] <= metrics["planned_returns_total"]
    ):
        raise SystemExit("a subset count exceeds its total")
    rate = metrics["premium_p1_4h_rate"]
    if rate is not None and not 0 <= rate <= 1:
        raise SystemExit("premium_p1_4h_rate outside 0-1")


def generate(data_dir: Path, out_path: Path) -> None:
    con = duckdb.connect(":memory:")
    for table, (rel, delim) in SOURCES.items():
        path = data_dir / rel
        if not path.is_file():
            raise SystemExit(f"Missing organizer file: {path}")
        # all_varchar: explicit casts only, so type sniffing cannot change a result.
        con.execute(
            f"CREATE TABLE {table} AS SELECT * FROM "
            "read_csv(?, header=true, all_varchar=true, delim=?)",
            [path.as_posix(), delim],
        )
    con.execute(LYON_SQL)
    con.execute(RESOLVED_SQL)
    con.execute(VANS_SQL)

    premium = con.execute(PREMIUM_SQL).fetchall()
    limit = timedelta(hours=4)
    premium_count = len(premium)
    within_4h = sum(end - start <= limit for start, end in premium)
    within_4h_working = sum(working_time(start, end) <= limit for start, end in premium)
    before_request = sum(end < start for start, end in premium)

    returns_total = con.execute("SELECT COUNT(*) FROM planif WHERE type = 'revisite'").fetchone()[0]
    waiting_total = con.execute(
        "SELECT COUNT(*) FROM planif WHERE statut = 'en_attente_piece'"
    ).fetchone()[0]
    in_other_van = con.execute(
        """SELECT COUNT(*) FROM planif w WHERE w.statut = 'en_attente_piece' AND EXISTS (
             SELECT 1 FROM stock_vehicules v WHERE v.ref = w.piece_attendue
               AND v.technicien <> w.technicien AND CAST(v.quantite AS INTEGER) > 0)"""
    ).fetchone()[0]
    ghost_strict, ghost_free = con.execute(GHOST_SQL).fetchone()

    rows = fetch_dicts(con, CASES_SQL)
    deliverable = deliverable_plan_ids(rows, fetch_dicts(con, "SELECT * FROM vans"))
    leads = Counter((r["van_tech"], r["piece_attendue"]) for r in rows)

    metrics = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "premium_p1_4h_rate": within_4h / premium_count if premium_count else None,
        "premium_p1_4h_rate_basis": "calendar",
        "premium_p1_count": premium_count,
        "waiting_parts_total": waiting_total,
        "waiting_parts_in_other_van": in_other_van,
        "deliverable_promises": len(deliverable),
        "planned_returns_total": returns_total,
        # Total = returns already recorded as fixed, i.e. the strict matches (docs/metrics.md).
        "ghost_returns_total": ghost_strict,
        "ghost_returns_strict": ghost_strict,
        "ghost_returns_free": ghost_free,
        "cases": [
            {
                "plan_id": r["planif_id"],
                "agence": r["agence"],
                "priorite": r["priorite"],
                "client": r["client_nom"],
                "tier": tier_of(r),
                "part": r["piece_attendue"],
                "van_tech": r["van_tech"],
                "status_reason": status_reason(r, leads[(r["van_tech"], r["piece_attendue"])]),
            }
            for r in rows
        ],
    }
    validate(metrics)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(metrics, f, indent=2, ensure_ascii=False)
        f.write("\n")

    for key, value in metrics.items():
        if key != "cases":
            print(f"{key}: {value}")
    for (agence, priorite), n in Counter((r["agence"], r["priorite"]) for r in rows).items():
        print(f"cases {agence} {priorite}: {n}")
    print(f"deliverable plan IDs: {', '.join(deliverable)}")
    # Visits starting before the request count as within 4 h; "without" drops them entirely.
    plausible = premium_count - before_request
    print(f"Premium P1 visits starting before the request: {before_request}")
    for basis, ok in (("calendar", within_4h), ("working hours", within_4h_working)):
        if plausible:
            print(
                f"Premium P1 within 4 h, {basis}: {ok}/{premium_count} = {ok / premium_count:.1%}; "
                f"without them {ok - before_request}/{plausible} = {(ok - before_request) / plausible:.1%}"
            )
    print(f"Wrote {len(rows)} cases to {out_path}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument("--out", default=Path("public/metrics.json"), type=Path)
    args = parser.parse_args()
    generate(args.data_dir, args.out)
