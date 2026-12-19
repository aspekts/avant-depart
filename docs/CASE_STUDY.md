# Brévane Continuité — Brévane 2.0

> **One-line pitch:** Brévane sells a 4-hour Premium response it misses about half the time. Continuité finds the earlier visit Brévane can actually keep, using technicians, parts and time it already has, and only offers it once the people involved confirm.

| Field | Details |
|---|---|
| **Team Name** | Lafayette |
| **Builders (2)** | Marcus Kamuntu ([GitHub @aspekts](https://github.com/aspekts)) · Pedro Fernandes ([GitHub @PedroMarkFernandes](https://github.com/PedroMarkFernandes)) |
| **Live Frontend / App URL (1-Click Testable)** | **[https://avant-depart.vercel.app](https://avant-depart.vercel.app)** |
| **Demo Link** | **[DEMO_VIDEO_URL]** *(2-min screen recording, English voice-over, French UI)* |
| **AI Agent Orchestration Chart** | **Embedded in Section 5 below** *(+ uploaded separately on BuilderBase as AI-WORKFLOW.md)* |

> **Judge 1-Click Access:** no login. Open the URL, and the Sushi Kumo case loads. Use **FR · EN** (top right) to switch language. Everything runs in a sandbox: *aucun client prévenu*.

---

## 1. The Problem & Who This Is Built For

- **Target Human Users:** the **dispatcher** at Gennevilliers deciding who goes where today, and the **van technician** (*Émilie Breton, professional-kitchen technician since 2002*) who has to confirm on her phone, in French, in seconds. The buyer is the **CEO under court safeguard**, who asked: *"Tell me where we're losing money, with a number, and what to do on Monday."*
- **What We Discovered in Brévane's Data** (all computed in `scripts/generate_metrics.py`, definitions in `docs/metrics.md`):
  - **Premium contracts promise a technician within 4 hours for urgent breakdowns. Brévane keeps it 48% of the time even counting only working hours** (37.5% in calendar hours; customers with no contract get 33.7%). Active Premium contracts are worth **€625k a year**.
  - **22 of 95 booked return visits go to faults already recorded as fixed**, with the expected part installed before the planned date. **18** of them would free a usable slot.
  - **9 customers waiting for a part could be seen sooner**: the part is already in a van at their own branch (6 urgent P1). Example: **Sushi Kumo Nanterre** (Premium), dishwasher down since 26 Nov, booked for **Saturday 5 Dec**. The board it needs (REGUL-VUL-107, warehouse stock 0) is in **Émilie's van**, and her Tuesday afternoon is booked to revisit a fridge that was fixed on 25 Nov.
  - **Lyon is worse, but hidden:** 10 of Lyon's 20 booked return visits go to faults that a later paper job sheet says were fixed, and 5 of them appear nowhere except in the typed-up notes (typed in a median of 8 days late).
  - **The interviews don't match the data:** planners say "we fix 9 out of 10 on the first visit", but the data says **69% in Paris, 72% in Lyon**. Lyon says it has "half as many return visits", but both sites are at **≈34%**.
- **Why Current Tools Fail Them:** the schedule (planning export), the repair notes (field app / Lyon paper), van stock and contracts sit in separate systems nobody reads together. Brévane can't hire a coordinator (court safeguard: **no hiring, no firing, nothing over €10k without the administrator**). A dashboard would be one more tool nobody opens. The fix has to sit inside the dispatcher's decision and the technician's phone.

---

## 2. What We Built — Brévane 2.0 in Action

1. **Tableau (dispatch):** an urgent Premium case shows the earliest promise Brévane could back (*aujourd'hui 13h30–15h30 au lieu de samedi*), and the **three checks** that must pass first, each linked to its source record: the old return visit can be released · the part is physically in the van · the technician can be there in time (evidence: free calendar + 15 past trips, median 36 min).
2. **Terrain (technician phone, French):** Émilie answers in taps, or in free French text that the AI turns into answers *she then confirms*.
3. **Client:** the customer card only shows the earlier slot once everything is verified, and **Saturday stays booked** until then. If anything fails, the offer is withdrawn and the reason is shown.
4. **Liste (promesses à rattraper):** the computed list of every case where Brévane could keep a promise sooner (9 deliverable, 18 leads, 22/95 ghost returns), including Lyon rows with their reason.

---

## 3. Live Proof & How to Test in 60 Seconds

1. **Click:** open [the live app](https://avant-depart.vercel.app). The Sushi Kumo case (PLAN-2026-0094, real Brévane records) loads in **Tableau**.
2. **Try:** go to **Terrain**, confirm as Émilie, return to **Tableau** and propose the slot, then check **Client**. Then use **"Changer les faits" → « La pièce n'est plus dans le camion »**.
3. **Verify:** the offer is withdrawn, Saturday is kept, and the reason is shown. Open **Liste** to see the computed cases. Every number comes from `public/metrics.json`, generated from the organiser data by `scripts/generate_metrics.py`.

---

## 4. Business Value & Bigger Vision

- **Immediate Impact for Brévane 2.0:** it protects €625k a year of Premium contracts by making the 4-hour promise keepable. It frees technician slots now wasted on ghost returns (22 in one week of schedule), and it uses stranded parts already on the road, all with **the same 150 people, vans and stock**. Pilot offer: 8 weeks, Paris + Lyon, under the €10k court-approval limit, paid mainly per customer actually seen sooner.
- **Beyond Brévane (Kaoly / Real SMB Scale):** every field-service SMB has the same split between schedule, notes, stock and contracts. Continuité is a first working piece of Kaoly's *Living Company Brain*: one service record per repair, built from the company's own exports, read-only, with humans approving every change. Next: the same record feeds billing, warranty claims and Lyon's job sheets.

---

## 5. Mandatory AI Workflow Visual Flowchart (10 Points)

*See AI-WORKFLOW.md for the full version.*

```mermaid
flowchart TD
    subgraph D["1 · Discovery (10:00–10:45)"]
        RAW["Organiser data room<br/>20 French CSV/JSONL + 15 interviews + 13 memos"]
        R1["Claude: brief, interviews, claims vs data"]
        R2["GPT Astra: case hunting + evidence chains"]
        R3["Python + DuckDB: every number recomputed in code"]
        RAW --> R1 & R2 & R3
    end
    subgraph S["2 · Decide (10:45–11:30)"]
        H["Humans: persona, hero case, scope cuts<br/>Avant Départ → Continuité pivot"]
    end
    R1 & R2 & R3 --> H
    subgraph B["3 · Parallel agent lanes (11:30–15:30)"]
        G["Gemini Neon<br/>design system + integration"]
        A["Astra<br/>data + decision engine + tests"]
        O["Opus<br/>customer & technician views + UX review"]
        P["Claude Code (Pedro)<br/>metrics generator + docs"]
    end
    H --> G & A & O & P
    subgraph V["4 · Verify & ship"]
        T["npm test + build · offline-recomputed metrics<br/>judge cold tests, 390 px, incognito"]
        DEP["Vercel deploy · Neon Postgres sandbox"]
    end
    G & A & O & P --> T --> DEP
```

- **Models & Roles:** [CONFIRM WITH MARCUS: models per lane]. In the product, **gpt-5.4-mini** only turns French free text into a structured suggestion. The rules engine and humans decide.
- **Orchestration / Parallelism:** one owner per agent lane with no overlapping files; separate branches; one integrator merges reviewed changes.
- **Verification Loop:** every on-screen number is generated by code from the raw files and checked against an independent recomputation. Example: we caught **77 Premium records whose visit starts before the request**, and we quote the most generous figure rather than the most dramatic.

---

## 6. Architecture, External APIs & Credits

- **Hosted Infrastructure:** Next.js (App Router) on Vercel · Neon Postgres (version-checked, per-session sandbox) · offline DuckDB/Python generators → static JSON (raw organiser data is never committed)
- **External APIs / Web Data Used:** OpenAI gpt-5.4-mini (French field-text interpretation, read-only, server-side key)
- **Sponsor Tools Used:** [None / list if used]
- **Open-Source Credits:** Next.js, React, Tailwind, DuckDB, pandas, @neondatabase/serverless

*(Marcus's existing setup / tests / Neon / regeneration sections go below this line.)*
