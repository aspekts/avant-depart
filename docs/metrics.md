# `public/metrics.json`: definitions and caveats

Screen D reads this file. It is computed offline from the raw organiser files; nothing is hardcoded.

```powershell
python scripts\generate_metrics.py --data-dir ..\kaoly-data\data
```

Requires `pip install duckdb`.

## Definitions

| Field | Definition | Value on the 1 Dec 2026 snapshot |
|---|---|---|
| `premium_p1_count` | Completed P1 breakdowns in Paris recorded under a Premium contract | 504 |
| `premium_p1_4h_rate` | Share that started within 4 calendar hours of the request | 37.5% |
| `waiting_parts_total` | Planned visits waiting for a part, Paris and Lyon | 43 |
| `waiting_parts_in_other_van` | Of those, the part is in stock in another technician's van. Same rows as `cases` | 18 |
| `deliverable_promises` | Of those 18, jobs that still need a visit and can each be given their own part from a van at the same branch (list below) | 9 |
| `planned_returns_total` | All planned return visits, Paris and Lyon | 95 |
| `ghost_returns_strict` | Planned returns (out of 95) where a later visit on the same machine, linked to the same original job, was completed and resolved with the expected part | 22 |
| `ghost_returns_total` | Same as strict | 22 |
| `ghost_returns_free` | Strict returns whose technician has no other booking in that slot, so cancelling would free it | 18 |

In `cases`, `tier` is the active contract covering the machine, otherwise `hors contrat`. `van_tech` is one lead: same agency first, then the van with the most stock above its kit target, then the lowest ID.

## The 9 deliverable promises

| Plan ID | Priority | Part | Van(s) at the same branch |
|---|---|---|---|
| PLAN-2026-0002 | P1 | REGUL-KAL-100 | E068 |
| PLAN-2026-0018 | P1 | GENVA-THE-114 | E084 |
| PLAN-2026-0047 | P1 | GENVA-VUL-100 | E056 or E064 |
| PLAN-2026-0065 | P1 | VEVAP-KAL-100 | E084 |
| PLAN-2026-0067 | P1 | COMP-FRI-100 | E058 |
| PLAN-2026-0094 (Sushi Kumo) | P1 | REGUL-VUL-107 | E064 |
| PLAN-2026-0037 | P2 | VEVAP-POL-100 | E066 |
| PLAN-2026-0077 | P2 | ELECV-GLA-114 | E052 |
| PLAN-2026-0050 | P3 | ELECV-POL-142 | E086 |

The other 9 of the 18 are left out because:

- **Already recorded as fixed (6):** 0001, 0007, 0011, 0015, 0036, 0051.
- **Part only in the other branch's van (2):** 0014, 0054.
- **Part already given to a more urgent job (1):** 0076 (P3) wants the same single REGUL-KAL-100 as 0002 (P1).

All 9 are in Paris: one of the two Lyon jobs is already recorded as fixed, and the other's part is only in Paris vans. "Deliverable" still depends on the technician confirming the part. A free slot, travel time and skills are not checked.

## Premium P1 within 4 hours: the four readings

| Clock | All 504 visits | Without the 77 that start before the request (427) |
|---|---|---|
| Calendar hours | **37.5%** (189), published | 26.2% (112) |
| Working hours, Mon–Fri 08:00–18:00 | 48.0% (242) | 38.6% (165) |

In working hours, a call at 17:30 on Friday visited at 10:00 on Monday counts as 2 h 30. Public holidays are not excluded.

## Caveats to know for Q&A

- **37.5% is the more favourable calendar-hours reading.** In 77 of the 504 cases the recorded visit starts before the request (same day). They count as "within 4 h". Without them the rate is 26.2%, still in calendar hours.
- **Calendar hours, on purpose.** The contract promises Premium "4 h (P1)", while Essentiel and Confort are in "heures ouvrées" (working hours).
- **The 504 are source rows.** Two are duplicates (502 distinct visits).
- **18 jobs is not 18 parts.** Some jobs compete for the same single part, some parts are in the other agency's van, and some faults are already recorded as fixed. Each case says so in `status_reason`.
- **Van stock is a record, not a confirmation.** The technician must confirm the part is there.
- **The 22 covers Paris only.** Lyon job sheets have no original-job column. Some Lyon returns can still be matched by machine and part (for example PLAN-2026-0001), so they are flagged for manual review rather than counted.
- **The README's 21 of 95 is an earlier count.** The filter above gives 22. PLAN-2026-0008 is not among them, because its repair visit has no original-job link.
