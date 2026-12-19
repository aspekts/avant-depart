# `public/metrics.json`: definitions and caveats

Screen D reads this file. It is computed offline from the raw organiser files; nothing is hardcoded. The same run writes `public/lyon-candidates.json`, the cases for the Lyon evidence reader (change the path with `--lyon-out`).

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

## Lyon

| Field | Definition | Value on the 1 Dec 2026 snapshot |
|---|---|---|
| `lyon_planned_returns_total` | Planned return visits at Vénissieux, part of the 95 | 20 |
| `lyon_ghost_candidates` | Of those, returns that may no longer be needed (rule below) | 10 |
| `lyon_ghost_no_parts_log` | Of those 10, the return sheet has no entry in `pieces_utilisees.csv` | 5 |
| `lyon_ghost_exact_equipment` | Of those 10, the return sheet's `Matériel` is exactly the planned machine ID | 7 |
| `lyon_rekey_median_days` | Median days from the visit (`Date interv`) to its entry in Excel (`Saisi le`), over the 12,807 sheets already keyed | 8 |
| `lyon_rekey_p90_days` | 90% of those sheets were keyed within this many days | 17 |
| `lyon_unkeyed_2026` | Sheets for 2026 visits with no `Saisi le` date | 135 |
| `lyon_sheets_without_invoice` | Sheets that no Lyon invoice cites in `Réf. bon` | 6,040 |
| `lyon_sheets_total` | All Lyon job sheets | 12,942 |

**Candidate rule.** A planned Vénissieux return (`type = revisite`) is a candidate when its original sheet exists in `interventions_lyon.csv` and another sheet for the same customer meets every condition below:

1. `Type` is `RETOUR` and `Etat` is `TERMINEE` (trimmed, any case).
2. Its visit date is after the original sheet's and **before the planned date** (`date_prevue`).
3. `Résultat` starts with `resolu`.
4. `Observations` mentions the expected part.

These conditions are applied before the shortlist; if several sheets still match, the earliest is kept. The machine is not required to match, because `Matériel` is often free text: 7 of the 10 name the planned machine ID exactly, the other 3 need a person to read the free text. All 10 already met conditions 1 and 2 before they were written into the SQL, so adding them did not change the list.

### The 10 candidates

| Plan ID | Expected part | Original sheet | Return sheet | `Matériel` on the return sheet | In parts log |
|---|---|---|---|---|---|
| PLAN-2026-0081 | FLUID-UNI-170 | LY26-5556 | LY26-5557 | le frigo cave | yes |
| PLAN-2026-0010 | REGUL-INO-100 | LY26-5609 | LY26-5610 | EQ-263288 | **no** |
| PLAN-2026-0012 | POMPE-FRI-128 | LY26-5559 | LY26-5560 | la machine a glace arrière-boutique | **no** |
| PLAN-2026-0087 | COMP-INO-100 | LY26-5535 | LY26-5536 | EQ-261728 | yes |
| PLAN-2026-0019 | MOTEX-KAL-100 | LY26-5436 | LY26-5437 | la hotte arrière-boutique | **no** |
| PLAN-2026-0006 | FLUID-UNI-149 | LY26-5515 | LY26-5516 | EQ-261322 | **no** |
| PLAN-2026-0093 | REGUL-INO-100 | LY26-5633 | LY26-5634 | EQ-248244 | yes |
| PLAN-2026-0001 | REGUL-KAL-100 | LY26-5539 | LY26-5540 | EQ-279388 | yes |
| PLAN-2026-0031 | REGUL-KAL-100 | LY26-5545 | LY26-5546 | EQ-272478 | **no** |
| PLAN-2026-0038 | GENVA-KAL-100 | LY26-5573 | LY26-5574 | EQ-247654 | yes |

In `lyon-candidates.json`, `targetEquipmentId` is always the machine in the planning file. Free text stays in `candidateReturnSlip.materiel` for the reader to resolve. `contratId` is null when no contract covers the machine (0012, 0031, 0038, 0081).

### Lyon caveats

- **Candidates are not confirmed.** A person must review each one. **Zero Lyon returns are confirmed unnecessary, and none has been cancelled.** They are never added to the 22 of 95 ghost returns or to the 9 Paris stock cases.
- **Lyon return sheets do not cite their original sheet.** The planning file links each return to its original sheet; the Lyon sheet export has no link back, so the match goes through customer, date and part text.
- **5 of the 10 have no parts-log entry.** The part appears only in the typed-up `Observations`.
- **135, not 86.** An earlier count of unkeyed sheets gave 86 because it only saw dates written `23/11/2026`. Another 49 are written `23/11/26`.
- **"Without invoice" does not mean "never billed".** 1,721 Lyon visit invoices cite no sheet at all. The 6,040 also include 291 cancelled visits and 131 where the customer was absent.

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
- **The 22 covers Paris only.** Lyon job sheets have no original-job column. Some Lyon returns can still be matched by machine and part (for example PLAN-2026-0001), so they are flagged for manual review rather than counted. See [Lyon](#lyon).
- **The README's 21 of 95 is an earlier count.** The filter above gives 22. PLAN-2026-0008 is not among them, because its repair visit has no original-job link.
