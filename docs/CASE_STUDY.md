# Clasp — Brévane 2.0

*(Built as “Clasp”; renamed Clasp. The repo and URL keep the old name.)*

> **One-line pitch:** Customers whose machine is still down after a first visit wait days for the return visit, sometimes while the part sits in another van. Clasp finds an earlier return visit Brévane could keep with the technicians, parts and time it already has, and only offers it once the people involved confirm.

| Field | Details |
|---|---|
| **Team Name** | Lafayette |
| **Builders (2)** | Marcus Kamuntu ([GitHub @aspekts](https://github.com/aspekts)) · Pedro Fernandes ([GitHub @PedroMarkFernandes](https://github.com/PedroMarkFernandes)) |
| **Live Frontend / App URL (1-Click Testable)** | **[https://tryclasp.vercel.app](https://tryclasp.vercel.app)** |
| **Demo Link** | **[DEMO_VIDEO_URL — not recorded yet]** *(planned: 2-min screen recording, English voice-over, French UI)* |
| **AI Agent Orchestration Chart** | **Section 5 below** · full version in [`AI-WORKFLOW.md`](AI-WORKFLOW.md) |

> **Judge 1-Click Access:** no login. Open the URL, and the Sushi Kumo case loads. Use **FR · EN** (top right) to switch language. Everything runs in a sandbox: *aucun client prévenu*.

---

## 1. The Problem & Who This Is Built For

- **Target Human Users:** the **dispatcher** at Gennevilliers deciding who goes where today, and the **van technician** (*Émilie Breton, professional-kitchen technician since 2002*) who has to confirm on her phone, in French, in seconds. The buyer is the **CEO under court safeguard**, who asked: *"Tell me where we're losing money, with a number, and what to do on Monday."*
- **What We Discovered in Brévane's Data** (all computed in `scripts/generate_metrics.py`, definitions in `docs/metrics.md`):
  - **Premium contracts promise a technician within 4 hours for urgent breakdowns. Brévane keeps it 48% of the time even counting only working hours** (37.5% in calendar hours; customers with no contract get 33.7%). This measures the first response to a breakdown call; Clasp works on a different clock, the return visit after a part is ordered, and does not change this figure.
  - **Customers left waiting for a part wait a median of 4 days for the return visit** (90th percentile: 11 days), about 4,200 times a year across both sites. **Premium customers wait just as long as customers with no contract** (4.2 vs 4.0 days). This is the clock Clasp works on.
  - **22 of 95 booked return visits go to faults already recorded as fixed**, with the expected part installed before the planned date. **18** of them would free a usable slot.
  - **9 customers waiting for a part are candidates to be seen sooner**: van stock records show the part in a van at their own branch (6 urgent P1). Van stock is a record, not a check: each one needs the technician to confirm the part is physically there, plus a free slot. Example: **Sushi Kumo Nanterre** (Premium), dishwasher down since 26 Nov, booked for **Saturday 5 Dec**. Van stock records the board it needs (REGUL-VUL-107, warehouse stock 0) in **Émilie's van**, and her Tuesday afternoon is booked to revisit a fridge that was fixed on 25 Nov.
  - **Lyon can't be checked from its exports alone:** for 10 of Lyon's 20 booked return visits, a later finished return sheet for the same customer says *résolu* and names the expected part (7 of them on the exact planned machine). For 5 of the 10, the part appears only in the typed-up notes, not in the parts log, and Lyon sheets are typed up a median of 8 days after the visit. None is confirmed yet: a Lyon planner must check each one, and they are not counted in the 22 or the 9 above.
  - **The interviews don't match the data:** planners say "we fix 9 out of 10 on the first visit", but the data says **69% in Paris, 72% in Lyon**. Lyon says it has "half as many return visits", but both sites are at **≈34%**.
- **Why Current Tools Fail Them:** the schedule (planning export), the repair notes (field app / Lyon paper), van stock and contracts sit in separate systems nobody reads together. Brévane can't hire a coordinator (court safeguard: **no hiring, no firing, nothing over €10k without the administrator**). A dashboard would be one more tool nobody opens. The fix has to sit inside the dispatcher's decision and the technician's phone.

---

## 2. What We Built — Brévane 2.0 in Action

1. **Tableau (dispatch):** an urgent Premium case shows the earliest promise Brévane could back (*aujourd'hui 13h30–15h30 au lieu de samedi*), and the **three checks** that must pass first, each linked to its source record: the old return visit can be released · Émilie confirms the part is physically in her van (stock records alone are not enough) · the technician can be there in time (evidence: free calendar + 15 past trips, median 36 min).
2. **Terrain (technician phone, French):** Émilie answers each check in taps.
3. **Client:** the customer card only shows the earlier slot once everything is verified, and **Saturday stays booked** until then. If anything fails, the offer is withdrawn and the reason is shown.
4. **Liste (promesses à rattraper):** the computed list of every case where Brévane could keep a promise sooner (9 Paris candidates first, then 9 other leads to review, 22/95 ghost returns). The Lyon rows include 2 other leads whose part is recorded in a Paris van (PLAN-2026-0001, PLAN-2026-0054).
5. **Lyon sheet reader (in Liste):** for a Lyon return visit, it shows the original and later job sheets with the exact quoted note (e.g. PLAN-2026-0006: *« Changé (FLUID-UNI-149). RAS. »*). Code first checks the same customer, a later finished return, and the expected part named in the note. An AI model (Claude Haiku 4.5, server-side, read-only) then reads the free-text note and suggests whether it refers to one of that customer's machines and confirms the fix. The server checks the suggestion, and a Lyon planner decides. It never changes the schedule. It covers all 10 Lyon candidates from `public/lyon-candidates.json`. A Lyon technician can also **type or dictate** an end-of-job note in French (« Dicter une mise à jour » / « Saisir une note »); dictation runs in the browser, and the note goes through the same checks, for the session only.

---

## 3. Live Proof & How to Test in 60 Seconds

1. **Click:** open [the live app](https://tryclasp.vercel.app). The Sushi Kumo case (PLAN-2026-0094, real Brévane records) loads in **Tableau**.
2. **Try:** go to **Terrain** and answer Émilie's checks. **Tableau** then shows Tuesday as proposed; in **Client**, tap **« Accepter mardi »**. Back in **Terrain**, tap **« La pièce n'est plus dans le camion »**.
3. **Verify:** before the customer accepts, losing the part withdraws the offer and Saturday stays booked. After acceptance, Tuesday is kept and the case is flagged for a person, never cancelled silently. The reason is shown each time. Open **Liste** to see the computed cases. Every number comes from `public/metrics.json`, generated from the organiser data by `scripts/generate_metrics.py`.

---

## 4. Business Value & Bigger Vision

- **Immediate Impact for Brévane 2.0:** customers already waiting for a part can be offered an earlier return visit, once the technician confirms. It can free technician slots now wasted on ghost returns (22 in one week of schedule, plus 10 Lyon candidates), and it puts to use parts that van stock records already show on the road, all with **the same 150 people, vans and stock**.
- **Business model (proposed, not signed):** **€25 per technician per month, never more than 25% of the value Clasp verifiably saves. No setup fee, the same price from day one.** For 62 technicians that's €1,550/month at most. The first 8 weeks cost at most ≈€2,900, under the €10k court-approval limit. Verified value is counted from the app's own decision log at agreed rates: €150 per freed slot that gets reused (below the rate card's €79 call-out + €92/h) and €100 per customer seen earlier. It's cheaper than the €39 per-technician field app Lyon couldn't fund, and it breaks even at about 10 reused slots a month. Details in `docs/OFFER.md`. Pitch deck: `docs/pitch/`.
- **Beyond Brévane (Kaoly / Real SMB Scale):** every field-service SMB has the same split between schedule, notes, stock and contracts. Clasp is a first working piece of Kaoly's *Living Company Brain*: one service record per repair, built from the company's own exports, read-only, with humans approving every change. The same per-technician, value-capped pricing works for any field-service SMB with 50–500 staff. Next: the same record feeds billing, warranty claims and Lyon's job sheets.

---

## 5. Mandatory AI Workflow Visual Flowchart (10 Points)

*Summary. The full chart, the in-product AI flow and the verification notes are in [`AI-WORKFLOW.md`](AI-WORKFLOW.md).*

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
        H["Humans: persona, hero case, scope cuts<br/>Avant Départ → Clasp pivot"]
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

- **Models & Roles:** GPT-6.3 Astra (case tracing, decision engine), Gemini Neon (UI integration), Claude Opus 5.5 (Lyon reader and UX review), Claude Code (metrics and Lyon data), with Claude and Gemini for research. In the live app, no model makes decisions: the rules engine and people do. The Lyon sheet reader uses Claude Haiku 4.5 (server-side, read-only) to read free French job-sheet notes. It suggests, the server checks, and a person confirms. If no API key is set, it shows the evidence only.
- **Orchestration / Parallelism:** one owner per agent lane with no overlapping files; separate branches; one integrator merges reviewed changes.
- **Verification Loop:** every on-screen number is generated by code from the raw files and checked against an independent recomputation. Example: we caught **77 Premium records whose visit starts before the request**, and we quote the most generous figure rather than the most dramatic.

---

## 6. Architecture, External APIs & Credits

- **Hosted Infrastructure:** Next.js (App Router) on Vercel · Neon Postgres (version-checked, per-session sandbox) · offline DuckDB/Python generators → static JSON (raw organiser data is never committed)
- **External APIs / Web Data Used:** Anthropic API (Claude Haiku 4.5) for the Lyon sheet reader, server-side, read-only. [CONFIRM: whether `/api/intent` (OpenAI gpt-5.4-mini) is used anywhere in the live flow]
- **Sponsor Tools Used:** [None / list if used]
- **Open-Source Credits:** Next.js, React, Tailwind, DuckDB, pandas, @neondatabase/serverless

*(Marcus's existing setup / tests / Neon / regeneration sections go below this line.)*