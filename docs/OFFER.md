# Clasp: offer and business model

> Replaces the earlier legal-style contract draft. The organisers asked for a **clear, justifiable business model**, not legal structure. Figures marked *(data)* are computed from the organiser files. Figures marked *(assumption)* are ours, stated openly.

## The offer in one line

> **Free to start. Brévane pays 25% of the value Clasp verifiably frees up, and never more than €25 per technician per month.**

## 1. Who pays, for what

- **Buyer:** Brévane's CEO, who is under court safeguard. She can't hire, can't spend over €10k without the administrator, and has no spare cash.
- **Users:** dispatchers (Paris + Lyon) and the 62 van technicians *(data)*. Nobody has to learn a new tool: technicians answer in taps on their phone, and dispatch approves.
- **What they buy:** fewer wasted return trips, and earlier return visits for customers whose machine is down, **with the same people, vans and parts**.

## 2. How it's priced

| Stage | Price | Why |
|---|---|---|
| **Pilot: 8 weeks, Paris + Lyon** | **€0 upfront.** 25% of verified value, **capped at €9,500** | No cash needed, and under the €10k court threshold, so the CEO can sign it alone. Brévane only pays out of value it has already received |
| **After the pilot** | **€25 per technician per month** (62 techs = **€1,550/month, €18.6k/year**), **but never more than 25% of verified value in a quarter** | Per-technician pricing matches how value is created: one technician's time and van. It's cheaper than the €39 per technician field app Lyon couldn't afford *(data, organiser docs)*. The value cap means Brévane never pays more than a quarter of what it saves |
| **Kaoly, at scale** | The same per-technician model for any field-service SMB (50–500 staff) | Read-only exports, no integration project, onboarding in days |

## 3. What "verified value" means (simple and countable)

Every decision is already logged in the app, and confirmed by the technician and the dispatcher. We count two events:

1. **A freed slot that gets reused:** a booked return visit is released because the fault was already fixed, and dispatch gives that slot to another job. **Agreed value: €150 per reused slot** *(assumption: below the rate-card value of a 2-hour slot, €79 call-out + €92/h labour; technician cost is about €36–55k/year loaded (data))*.
2. **An earlier return visit:** a customer waiting for a part is seen earlier because the part was found in a van at their branch. **Agreed value: €100 per visit** *(assumption: covers the avoided wait, the avoided warehouse order or Saturday call-out, and keeping the customer)*.

**We earn 25% of that:** €37.50 per reused slot, €25 per earlier visit.

## 4. Why it's worth it for Brévane (the CEO's question: "a number")

- **Volume** *(data)*: about **4,200 customers a year** are left waiting for a part after a first visit (3,206 Paris + 1,027 Lyon), and Brévane makes about **5,600 return visits a year**. Customers wait a median of **4 days** for the return (90th percentile: 11 days), and **Premium customers wait just as long as customers with no contract** (4.2 vs 4.0 days).
- **One week of schedule** *(data)*: **22** Paris return visits go to faults already recorded as fixed, plus **10 Lyon candidates** in the paper notes. **9** waiting customers have their part recorded in a van at their own branch. These are candidates, and each needs a person to confirm.
- **Break-even for the subscription:** €1,550/month ÷ €150 = **about 10 reused slots a month** across the whole company. We found about 30 candidates in a single week. Even if only a third are real and reused, that's about 40 a month, roughly **€6,000/month of value for €1,550**. Because of the value cap, Brévane pays at most 25% of whatever it actually gets.
- **For the recovery plan:** the court needs about €1M/year better results. This isn't the whole answer, but it's measurable from week 1, costs nothing upfront, and creates no new headcount.

## 5. How the pilot works

1. **Week 0:** read-only exports from both sites. Agree the baseline: return-visit wait (median 4 days), share of returns to already-fixed faults, and stranded parts.
2. **Weeks 1–8:** dispatchers use Clasp on urgent and Premium cases first. Technicians confirm in taps. Lyon cases come from the sheet reader, with a person confirming each, and Lyon technicians can type or dictate their end-of-job update on their phone so it is linked the same day.
3. **Every week:** a one-page report with reused slots, earlier visits, the value at the agreed rates, and the fee (25%, capped).
4. **Week 8:** decide. Either move to the subscription (with the value cap) and take it to the administrator with the pilot evidence, or stop with no further cost.

## 6. Ground rules (one line each)

- No hiring, no firing, no role changes. It frees time and replaces nobody.
- Read-only. We never write to Sellsy, Sage, EBP or the field app.
- A person approves every change, and the original booking stays until a replacement is confirmed.
- Data stays in the EU, nothing goes to customers without approval, and either side can stop with 7 days' notice.

## 7. Likely questions

- **"Why 25%?"** It's low enough that Brévane keeps three-quarters of every euro, and high enough that we're paid to find real value, not alerts.
- **"Why per technician?"** The value sits in each technician's time and van. It's easy to budget, and it grows with the company, not with how much data it has.
- **"What if it finds nothing?"** Then Brévane pays nothing in the pilot, and never more than 25% afterwards.
- **"Isn't €150 a slot made up?"** It's an agreed rate, set below Brévane's own rate card, so the value is never overstated. We'll use whatever number the CFO is comfortable with.