# BlitzResearch Onboarding — Full Plan

Single reference for the ideal onboarding flow, tooltips, backend needs, and tier-based behaviour. No code; implementation-ready.

---

## 1. Flow Overview

| Step | When it shows | What user sees | After action |
|------|----------------|----------------|--------------|
| **1. Welcome** | Right after login (token valid), only if `onboarding_seen` is false. | Plan, credits, expiry, one-liner, “Start your first extraction” + Skip. Optional tooltip on “Credits available”. | “Start” → Step 2. Skip → Step 2. |
| **2. What can you analyze?** | After Step 1 (or if they skipped). Only if no “first run completed” yet. | 3 big cards (Play Store, Product Reviews, YouTube). Hover tooltips on each card. | Click card → open that tool (Step 3 in context). |
| **3. Guided first run** | When they’re in a tool and it’s their first time in that tool (or first run ever). | Same tool UI + example input + “Try with sample data”. Optional ? tooltip on input. | Submit or “Try with sample” → run extraction → Step 5. |
| **4. Credit explanation** | Shown as one line + optional tooltip only (no page). | Banner/line near first-run CTA or in header: “Each extraction uses credits… Starter: 100, Pro: 300. Buy more anytime.” Tooltip on “credits” in header (first time only). | No “next step”; they just read and continue. |
| **5. Result + aha** | After first extraction completes. | Result (themes, sentiment, complaints, requests). “Credits remaining: XX” (optional first-time tooltip). “Export” + “Run another”. | They use the product; backend marks “first run completed” when applicable. |
| **6. Upgrade prompt** | Only after they’ve seen at least one result (first run completed). | Banner: “Starter unlocks: 100 credits, deeper reports, no limits” + “Upgrade to Starter”. Optional tooltip on CTA. Dismissible. | Dismiss or click to pricing/checkout. |
| **Done** | When `onboarding_seen` is true (user chose “Don’t show again”) or after they’ve completed first run and dismissed upgrade. | Normal app; no more onboarding sequence. | — |

---

## 2. Skip & “Don’t show again”

- **Skip on Step 1** → User goes to **Step 2 (3 cards)**. They still see “What can you analyze?” once.
- **No global “Don’t show again” on Step 1** — if they skip, they can still hit Step 2 and Step 3.
- **“Don’t show onboarding again”** appears **after first run** (or in a small link on Step 1 footer). Once set, user never sees the onboarding sequence again; they land in the app (last tool or default).

---

## 3. Tooltips (where and when)

- **Step 1 (Welcome)**  
  - Optional **tooltip on “Credits available”** (e.g. first time only): *“Credits are used per extraction. Free tier includes X; you can buy more anytime.”*  
  - Keeps Step 4 light and avoids a separate credits page.

- **Step 2 (3 cards)**  
  - **Hover tooltips on each card**: one line each (can be tier-aware — see Tier section).  
  - Play Store: *“Get bugs, feature requests, and sentiment from app reviews.”*  
  - Product Reviews: *“Turn Amazon/review-site text into themes and complaints.”*  
  - YouTube: *“Mine comments for hooks, questions, and trends.”*

- **Step 3 (Input screen)**  
  - Optional: small **?** next to the input with: *“Paste a store link or paste raw review text. We’ll detect the type.”*  
  - Avoid tooltips on every field; one contextual tip is enough.

- **Step 4 (Credits)**  
  - **Banner or inline line** under the first run CTA.  
  - Optional **tooltip on “credits”** in nav/header (first time): *“1 credit ≈ 1 unit of data; full reports use more.”*  
  - Keep it to one short sentence + one optional tooltip; no modal or page.

- **Step 5 (Result)**  
  - Optional: first time only, small **tooltip on “Credits remaining”**: *“This run used X credits. Buy more in Settings or after you hit zero.”*

- **Step 6 (Upgrade)**  
  - Optional **tooltip on “Upgrade to Starter”**: *“One-time purchase, credits valid 3 months.”*  
  - Don’t add tooltips on every bullet; keeps the banner scannable.

**Tooltip policy:** Plan/credits (Step 1): once. Card descriptions (Step 2): always (short and helpful). Input help (Step 3): once or always. Credits line (Step 4): always. “Credits remaining” / “Upgrade” (Steps 5–6): first time only for tooltips; banners can stay until dismissed.

---

## 4. Frontend state to track

- **From backend (after login):**  
  `plan` (or tier), `credits_remaining`, `credits_expiry` (or equivalent), and **`first_extraction_done`** (boolean).
- **Local only:**  
  `onboarding_seen` (boolean) = “Don’t show onboarding again”.
- **When to show each step:**  
  - Step 1: token valid + `onboarding_seen === false`.  
  - Step 2: after Step 1 (or skip) and `first_extraction_done === false`.  
  - Step 3: first time in a tool (or first run ever).  
  - Step 5: after an extraction completes.  
  - Step 6: only when `first_extraction_done === true` and not dismissed.

---

## 5. Backend requirements

### A. Data you already have (no change if already there)

- **GET /me (or equivalent)** returns:
  - `plan` (e.g. `"free" | "starter" | "pro"`)
  - `credits_remaining`
  - `credits_expiry` (date or null)
  - `email`

### B. Backend changes needed

1. **“First run completed” flag**
   - Add a field on the user, e.g. **`first_extraction_done`** (boolean).
   - When the **first successful extraction** (or first run that consumes credits) completes, set it to `true`.
   - **GET /me** returns this flag so frontend can:
     - Show Step 2 only if `first_extraction_done === false`.
     - Show Step 6 only if `first_extraction_done === true`.
   - Set the flag in the same place you deduct credits / persist extraction result; no new endpoint required.

2. **Optional: Free AI report used**
   - For free tier: **`free_ai_report_used`** (boolean) so we can show “Unlock your 1 AI report” only until they’ve used it, then “You’ve used your 1 free report; upgrade for more.” If not added, frontend can show a single post–first-run upgrade nudge for free users.

3. **Email follow-up (post-signup)**
   - Trigger when user is created (e.g. after `/signup-free` or after first paid verification).
   - **Subject:** “Your BlitzResearch access + what you can do”
   - **Content:** You now have: ✓ 5 free raw extractions, ✓ 1 full AI quick report, ✓ access to all tools. CTA: “Run your first analysis”.
   - Optional later: second email when `first_extraction_done` becomes true (“You’ve run your first analysis — here’s how to go deeper”).

4. **No other backend changes** for onboarding (tool list, sample data, upgrade copy are frontend-only).

---

## 6. Tier-based onboarding

Onboarding **structure** is the same for all tiers; **copy, tooltips, and nudges** depend on **plan/tier**.

### Why tier matters

- **Free:** Emphasize what they *can* do (raw extractions, 1 AI report), then **nudge** toward using that 1 AI report and later upgrading.
- **Starter:** Emphasize credits, no extraction limits, “deeper reports” — reinforce value.
- **Pro:** Emphasize scheduling, higher credit pool — no upgrade nudge; optional “Set up scheduling” or “Invite a teammate” later.

---

### Step 1 — Welcome (by tier)

| Tier     | What to show |
|----------|--------------|
| **Free** | “Plan: Free”, “5 raw extractions + 1 AI report” (or equivalent). One-liner. Sub-line: “You have 1 full AI report to use — we’ll show you when to use it.” CTA: “Start your first extraction”. Skip allowed. |
| **Starter** | “Plan: Starter”, “Credits: 100”, expiry (e.g. “Valid for 3 months”). Same one-liner. “You have 100 credits for extractions and full AI reports.” CTA + Skip. |
| **Pro** | “Plan: Pro”, “Credits: 200/300”, expiry. Same one-liner. “Scheduling and full access to all tools are enabled.” CTA + Skip. |

Tooltip on “Credits available”: Free = “Credits used per extraction. Free includes X; upgrade for more.” Starter/Pro = “Credits used per extraction. Buy more in Settings when you need them.”

---

### Step 2 — What can you analyze? (by tier)

- Same 3 cards for everyone. **Card tooltips** can be tier-aware:
  - **Free:** e.g. “Get bugs and sentiment from app reviews. Use your 1 AI report for a full summary.”
  - **Starter/Pro:** e.g. “Get bugs, feature requests, and sentiment from app reviews. Full AI reports use credits.”

---

### Step 3 — Guided first run (by tier)

- Same UX (example input + “Try with sample data”) for all tiers.
- Optional micro-copy:
  - **Free:** “Your first run won’t use your 1 AI report yet — we’ll prompt you when you can unlock it.”
  - **Starter/Pro:** “Each run uses credits; you have plenty to explore.”

---

### Step 4 — Credit explanation (by tier)

- One line + tooltip; numbers tier-specific:
  - **Free:** “Extractions use credits. Free tier includes X. You have 1 full AI report. Upgrade for more.”
  - **Starter:** “Each extraction uses credits. You have 100. You can buy more anytime.”
  - **Pro:** “Each extraction uses credits. You have 200/300. You can buy more anytime.”

---

### Step 5 — Result + aha (by tier)

- Same result UI for everyone.
- **Nudge by tier:**
  - **Free, haven’t used 1 AI report yet:** Highlight “Unlock your 1 free AI report for a full summary of this data” + CTA “Generate AI report”. After they use it: “You’ve used your 1 free AI report. Upgrade to Starter for more.”
  - **Free, already used 1 AI report:** “Upgrade to Starter for more credits and reports.”
  - **Starter:** “Credits remaining: XX. Run another or export.” Optional: “Pro adds scheduling and more credits.”
  - **Pro:** “Credits remaining: XX. Run another or export.” No upgrade nudge; optional “Set up scheduling” or “Export to share” later.

---

### Step 6 — Upgrade prompt (by tier)

| Tier     | Banner / CTA |
|----------|--------------|
| **Free** | “Starter unlocks: 100 credits, deeper reports, no extraction limits.” CTA: “Upgrade to Starter”. Optional tooltip: “One-time purchase, credits valid 3 months.” |
| **Starter** | “Pro unlocks: more credits, scheduling, and priority support.” CTA: “Upgrade to Pro”. Shown only if we want to upsell; can be less prominent or later. |
| **Pro** | No upgrade banner. Optional later: “Set up scheduling?” or “Invite a teammate” (separate from onboarding). |

---

### Tier summary table

| Tier    | Step 1 highlight           | Step 5 nudge                               | Step 6 banner              |
|---------|----------------------------|--------------------------------------------|----------------------------|
| Free    | 1 AI report, limited credits | “Unlock your 1 AI report” then “Upgrade for more” | “Upgrade to Starter”       |
| Starter | 100 credits, expiry        | Credits remaining, optional Pro            | Optional “Upgrade to Pro”  |
| Pro     | Credits, scheduling        | Credits remaining, no upgrade              | No upgrade; optional “Set up scheduling” later |

---

## 7. Email follow-up

- **When:** Right after signup (user created).
- **Subject:** “Your BlitzResearch access + what you can do”
- **Content:** You now have: ✓ 5 free raw extractions, ✓ 1 full AI quick report, ✓ access to all tools. CTA: “Run your first analysis”.
- Optional: second email when `first_extraction_done` becomes true (“You’ve run your first analysis — here’s how to go deeper”).

---

## 8. Principles (recap)

- One concept per step; first run is sacred (no upgrade prompt before first result).
- Credits are supporting cast: one line + optional tooltip; no dedicated page.
- “Try with sample data” is the main activation lever; tooltips support, not replace.
- Upgrade nudge only after first result; tier determines copy and target (Free → Starter; Starter → Pro optional).
- Onboarding depends on tier: free gets “unlock 1 AI report” nudge, then upgrade; starter/pro get credits and optional upsell.

---

*Last updated: plan consolidated into this single MD. No code; implementation-ready.*
