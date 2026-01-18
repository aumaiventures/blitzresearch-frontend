# Credit Tiers Table

## Base Credits by Tier
- **QUICK**: 10 credits (base)
- **STANDARD**: 15 credits (base)
- **DEEP**: 20 credits (base)

## Multiplier System
- **1.0x**: Up to 5 AI input units (base price)
- **1.25x**: 5-10 AI input units
- **1.5x**: 10-20 AI input units
- **2.0x**: 20-40 AI input units (maximum)

## Credit Range Calculation
- **QUICK**: 10 (base) to 20 (10 × 2.0) credits
- **STANDARD**: 15 (base) to 30 (15 × 2.0) credits
- **DEEP**: 20 (base) to 40 (20 × 2.0) credits

---

## Endpoint Credit Mapping

| # | Endpoint | Tier | Base Credits | Range | Notes |
|---|----------|------|--------------|-------|-------|
| 1 | **Trend Spotter** | QUICK | 10 | 10-20 | Volume based on comments analyzed |
| 2 | **Influencer Scout** | QUICK | 10 | 10-20 | Always 1.0x (lightweight) |
| 3 | **Monetization Spy** | QUICK | 10 | 10-20 | Always 1.0x (lightweight) |
| 4 | **Content DNA (no comments)** | STANDARD | 15 | 15-30 | Volume based on videos analyzed |
| 5 | **Content DNA (with comments)** | DEEP | 20 | 20-40 | Volume based on videos + comments |
| 6 | **Play Store bug_hunter** | QUICK | 10 | 10-20 | Volume based on review count |
| 7 | **Play Store health_check** | STANDARD | 15 | 15-30 | Volume based on review count |
| 8 | **Play Store before_after** | DEEP | 20 | 20-40 | Volume based on review count |
| 9 | **Play Store compare** | DEEP | 20 | 20-40 | Volume based on combined reviews from all apps |
| 10 | **YouTube Pulse** | DEEP | 20 | 20-40 | Volume based on topics × videos × comments |
| 11 | **Pain Point Miner** | DEEP | 20 | 20-40 | Volume based on comment_volume parameter |
| 12 | **Google Maps Report** | DEEP | 20 | 20-40 | Volume based on places count |

---

## Examples from Backend

### Trend Spotter (QUICK - 10 base)
- 300 comments → 10 credits (1.0x)
- 1,200 comments → 13 credits (1.25x)
- 3,000 comments → 20 credits (2.0x)

### Play Store Compare (DEEP - 20 base)
- 500 reviews → 20 credits (1.0x)
- 2,000 reviews → 30 credits (1.5x)
- 5,000 reviews → 40 credits (2.0x)

### Google Maps Report (DEEP - 20 base)
- 100 places → 20 credits (1.0x)
- 400 places → 30-40 credits (1.5x-2.0x)

---

## UI Display Format

**Before Generation:**
- Show range: "10-20 credits" or "Starting from 10 credits"

**After Generation:**
- Show breakdown: "10 base × 1.5x = 15 credits"
- Or if 1.0x: "15 credits" (simplified)

