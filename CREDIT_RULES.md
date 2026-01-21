# BlitzResearch Credit System - Final Rules

## Overview

BlitzResearch uses a **volume-based credit system** where credit costs are determined by:
1. **Report Type** (base credits)
2. **Data Volume** (size bucket surcharge)

Credits are **only consumed** when generating full AI reports. Data extraction and CSV downloads are **FREE**.

---

## 1. Base Credit Tiers

Every report type has a base credit cost:

| Report Type | Base Credits | Label | Purpose |
|------------|--------------|-------|---------|
| **QUICK** | 10 credits | Quick AI Report | Fast, scoped insights. No strategy synthesis. |
| **STANDARD** | 15 credits | Standard AI Report | Actionable, single-source decision support. |
| **DEEP** | 20 credits | Deep AI Report | High-synthesis, roadmap or expansion decisions. |

### Report Type Mapping

#### Play Store Tools
- **Bug Hunter** → `QUICK` (10 credits)
- **Health Check** → `STANDARD` (15 credits)
- **Before–After Analysis** → `DEEP` (20 credits)
- **App Comparator** → `DEEP` (20 credits)

#### YouTube Tools
- **Trend Spotter** → `QUICK` (10 credits)
- **Pain Point Miner** → `DEEP` (20 credits)
- **Content DNA Mapper** → `STANDARD` (15 credits) or `DEEP` (20 credits) depending on whether comments are included

#### Google Maps Tools
- **Market Mapper** → `DEEP` (20 credits)

---

## 2. Data Volume Buckets

Data volume determines if a **surcharge** is added to the base credits:

| Bucket | Reviews/Comments | Places | Extra Cost | Final Credits |
|--------|------------------|--------|------------|--------------|
| **SMALL** | ≤ 1,000 | ≤ 500 | None | Base credits only |
| **LARGE** | 1,001 - 2,000 | 501 - 2,000 | +10 credits | Base + 10 |
| **EXCEEDED** | > 2,000 | > 2,000 | Blocked | Cannot generate |

### Thresholds by Data Type

```typescript
DATA_THRESHOLDS = {
  comments: { small: 1000, hard: 2000 },
  reviews: { small: 1000, hard: 2000 },
  places: { small: 500, hard: 2000 }
}
```

---

## 3. Credit Calculation Examples

### Example 1: QUICK Report (Bug Hunter)
- **800 reviews** → SMALL bucket → **10 credits** (base only)
- **1,500 reviews** → LARGE bucket → **20 credits** (10 base + 10 surcharge)
- **2,500 reviews** → EXCEEDED bucket → **Blocked** (cannot generate)

### Example 2: STANDARD Report (Health Check)
- **500 reviews** → SMALL bucket → **15 credits** (base only)
- **1,200 reviews** → LARGE bucket → **25 credits** (15 base + 10 surcharge)
- **2,100 reviews** → EXCEEDED bucket → **Blocked** (cannot generate)

### Example 3: DEEP Report (Before–After Analysis)
- **300 reviews** → SMALL bucket → **20 credits** (base only)
- **1,800 reviews** → LARGE bucket → **30 credits** (20 base + 10 surcharge)
- **2,500 reviews** → EXCEEDED bucket → **Blocked** (cannot generate)

### Example 4: Google Maps (Places)
- **400 places** → SMALL bucket → **20 credits** (base only)
- **1,200 places** → LARGE bucket → **30 credits** (20 base + 10 surcharge)
- **2,500 places** → EXCEEDED bucket → **Blocked** (cannot generate)

---

## 4. Credit Cost Table

| Report Type | Small Dataset | Large Dataset | Exceeded |
|------------|---------------|---------------|----------|
| **QUICK** | 10 credits | 20 credits | Blocked |
| **STANDARD** | 15 credits | 25 credits | Blocked |
| **DEEP** | 20 credits | 30 credits | Blocked |

---

## 5. EXCEEDED Dataset Behavior

When a dataset exceeds the hard limit (> 2,000 reviews/comments or > 2,000 places):

1. **Frontend**: Shows a red warning banner indicating the dataset is too large
2. **Backend**: Returns a `413` status code with error message
3. **User Option**: Can still generate report with a **random small subset** of the data
   - The UI shows a warning that only a sample will be analyzed
   - Credits are charged based on the actual subset size (not the full dataset)

---

## 6. Credit Estimation (Before Generation)

### For Tools with FREE Extraction

After extraction completes, the frontend estimates credits based on:
- Data count from extraction response
- Data type (reviews/comments/places)
- Report type

**Display Logic:**
- **SMALL**: Shows exact credits (e.g., "This report will use 20 credits")
- **LARGE**: Shows exact credits + amber warning banner (e.g., "This report will use 30 credits" + "Large dataset detected")
- **EXCEEDED**: Shows red error banner + disables generate button (e.g., "Dataset too large (2,500 reviews). Maximum allowed: 2,000.")

### For Tools Without FREE Extraction

Shows a credit range:
- **QUICK**: "10-20 credits (depends on data volume)"
- **STANDARD**: "15-25 credits (depends on data volume)"
- **DEEP**: "20-30 credits (depends on data volume)"

Or simpler: "Starting from X credits" with tooltip explaining +10 for large datasets.

---

## 7. Credit Display After Generation

After a report is generated, the UI shows a breakdown:

### SMALL Dataset
```
20 credits
```

### LARGE Dataset
```
20 base + 10 (large dataset) = 30 credits
```

---

## 8. Zero Credits Behavior

When `credits === 0`:

- ❌ **Disable** "Generate AI Report" button
- ✅ **Allow**:
  - Viewing past reports
  - Running fresh data extraction (FREE)
  - Viewing raw data, charts, maps
  - Downloading CSV (FREE)

**UI Copy**: "You've used your credits. Top up to generate new AI reports."

---

## 9. Low Credit Warnings

### Warning Thresholds

| Condition | Warning Message |
|-----------|----------------|
| `credits === 0` | "You've used your credits. Top up to generate new AI reports." |
| `credits < cost of selected report` | "Not enough credits for this report" |
| `credits ≤ 20` | "You're running low on credits. Most teams top up at this stage." |

---

## 10. Credit Deduction Logic (Backend)

For every report generation event:

```json
{
  "event": "AI_REPORT_GENERATED",
  "report_type": "STANDARD",
  "base_credits": 15,
  "data_size_bucket": "LARGE",
  "credits_used": 25,
  "credits_before": 57,
  "credits_after": 32,
  "timestamp": "ISO-8601"
}
```

**Rules:**
- Credits should **never go negative**
- If user has insufficient credits, backend returns `402` status
- Credits are deducted only after successful report generation

---

## 11. API Response Fields

All paid report endpoints return:

```typescript
{
  "report": "...", // HTML report content
  "report_type": "DEEP", // QUICK | STANDARD | DEEP
  "data_size_bucket": "LARGE", // SMALL | LARGE
  "base_credits": 20, // From report_type
  "credits_used": 30, // base + surcharge if LARGE
  "credits_remaining": 70 // User's remaining balance
}
```

---

## 12. Error Responses

### Insufficient Credits (402)
```json
{
  "error": "Insufficient credits. You have 5 credits, but need 20 credits for this report."
}
```

### Dataset Too Large (413)
```json
{
  "error": "Dataset too large: 2,500 reviews exceeds limit of 2,000. Please narrow your selection."
}
```

---

## 13. Summary

### Key Principles

1. **Base credits** are determined by report type (QUICK: 10, STANDARD: 15, DEEP: 20)
2. **Large datasets** add a flat +10 credit surcharge
3. **Hard limits** block generation if exceeded (> 2,000 reviews/comments or > 2,000 places)
4. **Extraction and CSV downloads are FREE** - credits only used for AI reports
5. **Credits never go negative** - backend enforces this
6. **Frontend estimates** credits before generation using data from FREE extraction endpoints

### Credit Range Summary

| Report Type | Minimum | Maximum |
|------------|---------|---------|
| QUICK | 10 credits | 20 credits |
| STANDARD | 15 credits | 25 credits |
| DEEP | 20 credits | 30 credits |

---

## Implementation Files

- **Credit Logic**: `src/lib/credits.ts`
- **API Interfaces**: `src/lib/api.ts`
- **Report Preview**: `src/components/ReportPreview.tsx`
- **Tool Pages**: `src/pages/playstore/`, `src/pages/youtube/`, `src/pages/googlemaps/`

---

*Last Updated: Based on final volume-based credit system implementation*

