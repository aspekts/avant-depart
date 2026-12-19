# Clasp · Brévane

[Clasp](https://avant-depart.vercel.app/) helps a dispatcher decide whether an earlier appointment is possible. [Open the French demo](https://avant-depart.vercel.app/tableau) or [open it in English](https://avant-depart.vercel.app/tableau?lang=en).

[Download the editable pitch deck](docs/pitch/Clasp.pptx) or [read the PDF](docs/pitch/Clasp.pdf).

## Try the Sushi Kumo case

1. **Tableau** shows Saturday’s booking and the Tuesday slot currently held for Collectivia.
2. **Terrain** asks Émilie to verify the repair and physically check the part in her van. A stock record alone cannot release the slot.
3. **Tableau** asks planning to check travel and access, then explicitly release the Collectivia visit.
4. **Client** lets Sushi Kumo accept Tuesday. Until then, Saturday stays booked. Revoke a check before acceptance to see the offer withdrawn, or after acceptance to see an incident that requires human intervention.
5. **Liste** shows the original export and Lyon’s read-only evidence reader. See [metrics and limitations](docs/metrics.md).

This is a simulation. It sends no customer messages and makes no production scheduling changes. Old links with `?s=` or `?case=` still open the workspace. The Clasp wordmark returns to the landing page with a link to resume the same session.

The live demo uses `/api/continuite`. The [design system](DESIGN-SYSTEM.md) covers the handoffs, and the [case study](docs/CASE_STUDY.md) covers the business context. The earlier Avant Départ verification flow is documented below for reference.

## Original verification engine

Before a technician departs on a scheduled revisit (`revisite`), **Avant Départ** checks whether a subsequent completed intervention already resolved the same fault with the exact expected part—and enforces strict human-in-the-loop governance:

- **Recurrence** → `keep` (maintain scheduled journey)
- **Uncertainty / no strict proof** → `review_and_keep` (maintain by default)
- **Confirmed resolved with strict proof** → `release_proposed` (never auto-released)
- **Explicit dispatcher approval (version-checked atomic write)** → `released` (sandbox slot released only; zero real contacts or ERP writes)

---

## Verified Evidence vs. Fixtures

Reproduced offline from the public organizer repository (`https://github.com/abhinxx/kaoly-hackathon-2026`). Raw organizer CSVs are **never** committed or parsed at runtime.

- **Original verification case (`PLAN-2026-0064`, `verified_brevane`):**
  - Scheduled revisit `PLAN-2026-0064` (`2026-12-01 08:00-10:00`, Gennevilliers, `CLI-15806` *Le Saigon Bis 8*, `EQ-171743` Polarys ice machine, expected part `ELECV-POL-107`, tech `E085` Mathieu Chevalier, origin `INT-IDF-2026-17830`).
  - Completed visit `INT-IDF-2026-17831` (`2026-11-23 11:40`, tech `E063`, `statut=terminee`, `resultat=resolu`) already installed `ELECV-POL-107` (`pieces_utilisees.csv`).
  - Active slot overlap: `E085` is simultaneously `en_cours` on `PLAN-2026-0147` (*Snack Burger Station*, P1, `08:00-10:00`).
- **Additional verified cases (`verified_brevane`):** `PLAN-2026-0008` (IDF, `EQ-110282`, `COMP-KAL-114`, `INT-IDF-2026-18134` → `INT-IDF-2026-18135`) and `PLAN-2026-0087` (Lyon, `EQ-261728`, `COMP-INO-100`, `LY26-5535` → `LY26-5536`).
- **Explicit synthetic fixture (`synthetic_fixture`):** `FIXTURE-NO-PROOF-01` (labeled clearly in UI & JSON) to demonstrate deterministic server refusal when strict proof is absent.
- **Bounded metric:** **22 / 95** scheduled revisits are **strict review candidates** (per documented filter in `docs/metrics.md`; 18 releasable slots) — explicitly **not** claimed as "wasted journeys."

---

## AI Workflow & Architecture Flowchart

```mermaid
flowchart LR
  A[Offline DuckDB Script\nscripts/generate_evidence.py] -->|Static JSON snapshot\nno runtime CSV| B[src/data/evidence.json]
  B --> C[Next.js App Router\nPhone Terrain + Dispatch Views]
  C -->|Typed/Button input\nRead-only| D[/api/intent\nDeterministic rules +\noptional gpt-5.4-mini/]
  D -.->|Suggestion only\nauthorizesWrite=false| C
  C -->|Explicit human click\nexpectedVersion| E[/api/decision\nPure Deterministic Policy/]
  E -->|Single atomic CTE\nversion-checked| F[(Neon Postgres HTTP\ndemo_cases + decision_events)]
  F -->|1.5s polling\nper unguessable session_id| C
```

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# Optional: set DATABASE_URL in .env.local to your Neon Postgres connection string.
# Without DATABASE_URL, the app runs immediately in isolated server-memory sandbox mode.
npm run dev
```

### Run Tests & Production Build

```bash
npm test
npm run build
```

---

## Neon Postgres Migration

Apply `db/schema.sql` to your Neon Postgres database before enabling multi-device persistence:

```bash
# Using the server-only @neondatabase/serverless migration script (reads DATABASE_URL from env or .env.local):
npm run db:migrate

# Or via psql:
psql "$DATABASE_URL" -f db/schema.sql
```

Tables created:
- `demo_cases` — scoped by unguessable `session_id` + `case_id`, with optimistic concurrency `version`.
- `decision_events` — immutable per-session audit log written atomically inside the same SQL CTE as the version-checked `UPDATE`.

---

## Offline Evidence Regeneration (DuckDB)

```bash
python scripts/generate_evidence.py --data-dir /path/to/kaoly-hackathon-2026/data
```

Never commit raw `.csv`, `.jsonl`, `.duckdb`, transcripts, or `.env*` files.

---

## Vercel Deployment & Authentication (Do Not Deploy Until Ready)

1. Install Vercel CLI if missing: `npm i -g vercel` (or use `npx vercel`).
2. Authenticate interactively when ready: `vercel login` and verify with `vercel whoami`.
3. Link project and set `DATABASE_URL` in Vercel Project Settings → Environment Variables.
4. Deploy when Marcus gives the go-ahead: `vercel --prod`, then verify the live URL in an incognito browser.

---

## TODOs & Owners (Marcus & Pedro)

| Area | Owner | Next Action |
| :--- | :--- | :--- |
| Neon Postgres provisioning & `db/schema.sql` migration | Marcus | Provision Neon DB, run `db/schema.sql`, set `DATABASE_URL` locally & on Vercel |
| Expand `src/data/evidence.json` to full 22/95 verified candidate set | Marcus | Run `scripts/generate_evidence.py` offline against organizer checkout, verify counts & Lyon cases |
| Polish French mobile & dispatcher UX + judge demo flow | Pedro | Tune `src/components/AvantDepartApp.tsx` (1-tap phone ergonomics, QR/link handoff, visual polish) |
| Finalize CEO Safeguard Offer & 2-min demo walkthrough | Marcus + Pedro | Lock pricing defense (`< €10k` Phase 1 capex), record 2-min demo link, run `check_submission.py` by 17:00 |
