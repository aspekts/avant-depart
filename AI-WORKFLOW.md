# Clasp · AI Workflow (Team Lafayette)

Marcus Kamuntu & Pedro Fernandes · Kaoly Hackathon, Paris, 19 Dec 2026 · [Live](https://tryclasp.vercel.app) · [Repo](https://github.com/aspekts/avant-depart)

```mermaid
flowchart TD
    subgraph P1["Phase 1 · Discovery (10:00–10:45)"]
        RAW["Brévane data room<br/>20 French CSV/JSONL · 15 interviews · 13 memos"]
        A1["Marcus · GPT-6.3 Astra<br/>traces candidate cases record by record"]
        A2["Pedro · Claude + Gemini<br/>reads interviews, flags claims vs data"]
        A3["Pedro · Claude Code + DuckDB<br/>recomputes every number in code"]
        RAW --> A1 & A2 & A3
    end

    subgraph P2["Phase 2 · Human decision (10:45–11:30)"]
        SPEC["Marcus + Pedro<br/>persona, hero cases, approval rules<br/>pivot: Avant Départ → Clasp"]
        A1 & A2 & A3 --> SPEC
    end

    subgraph P3["Phase 3 · Parallel build lanes (11:30–16:00)"]
        T1["Astra · evidence + decision engine + tests"]
        T2["Gemini Neon · UI integration + design system"]
        T3["Claude Opus 5.5 · Lyon reader + UX review"]
        T4["Pedro · Claude Code<br/>metrics.json, 10 Lyon cases, test notes"]
        SPEC --> T1 & T2 & T3 & T4
    end

    subgraph P4["Phase 4 · Verify & ship (16:00–17:00)"]
        QA["66 tests + production build<br/>FR/EN, phone + desktop walkthroughs"]
        CLOUD["Human release review → Vercel"]
        T1 & T2 & T3 & T4 --> QA --> CLOUD
    end
```

- **Right model for each job:** Astra for record-by-record case tracing, Gemini Neon for consistent UI, Opus for an independent review of the riskiest flows (Lyon, technician and customer), Claude Code in plan mode for the data scripts. In the app, **Claude Haiku 4.5** only reads free French repair notes and suggests. Code checks the suggestion, and a person decides. No AI output moves an appointment.
- **Parallel without collisions:** one owner per lane, separate branches/worktrees, no shared files, and one human merges each reviewed change.
- **How we avoided AI slop:** every number comes from `scripts/generate_metrics.py`, run on the raw files and validated before the app reads it. Never from a model. Caught along the way: 77 Premium visits that start before the request (we quote the generous figure), Lyon dates written two ways (135 untyped sheets, not 86), and a pitch claim measured on the wrong clock, which we rewrote. We claim 22 of 95 returns *flagged for review*, not confirmed cancellations.
