# Tier Expiry Implementation - Frontend Changes

## Summary

The frontend has been updated to handle tier expiry and the new backend response structure. The backend now returns effective tier (FREE if expired) and includes expiry information.

## Changes Made

### 1. API Interfaces Updated (`src/lib/api.ts`)

- **`UserPlanResponse` interface**:
  - Added `tier_expired?: boolean` - true if tier has expired
  - Added `stored_tier?: 'FREE' | 'STARTER' | 'PRO'` - Original tier from DB (before expiry check)
  - Updated `tier` comment to clarify it's the effective tier (FREE if expired)
  - Updated `expiry_date` comment to clarify it's `tier_expires_at` from backend

### 2. Tier Utilities Updated (`src/lib/tiers.ts`)

- **`UserPlan` interface**:
  - Added `tier_expired?: boolean`
  - Added `stored_tier?: UserTier`
  - Updated comments to clarify effective tier vs stored tier

- **New function `getTierDisplayWithExpiry()`**:
  - Returns tier display name with "(expired)" suffix if tier has expired
  - Example: "Starter (expired)" or "Pro (expired)"

### 3. Auth Context Updated (`src/contexts/AuthContext.tsx`)

- **`refreshUserPlan()` function**:
  - Now maps `tier_expired` and `stored_tier` from backend response
  - Backend returns effective tier (already adjusted if expired)
  - Frontend stores both effective tier and original tier

### 4. UI Components Updated

#### TopBar (`src/components/TopBar.tsx`)
- Shows tier with expiry status using `getTierDisplayWithExpiry()`
- Displays amber styling if tier is expired
- Example: "Plan: Starter (expired)" in amber badge

#### PlanBilling (`src/pages/PlanBilling.tsx`)
- Shows expiry warning banner if `tier_expired` is true
- Displays original tier name in expiry message
- Shows expiry date with "Expired:" label if expired
- Uses `entitlements.allowed_report_types` directly (not `getAvailableReportTypes()`)
- Shows "Renew Plan" CTA instead of "Upgrade" if tier expired
- Amber styling for expired tier state

#### ReportTypeSelector (`src/components/ReportTypeSelector.tsx`)
- Already uses `canUseReportType()` which checks `entitlements.allowed_report_types`
- No changes needed - already respects backend entitlements

### 5. Error Handling

All required error codes are already handled in `src/lib/errorHandling.ts`:

- ✅ `FEATURE_LOCKED_BEFORE_AFTER` → Shows Pro upgrade screen
- ✅ `REPORT_TYPE_NOT_ALLOWED` → Shows tier upgrade message
- ✅ `RAW_EXTRACTION_LIMIT_REACHED` → Shows extraction limit reached
- ✅ `AI_REPORT_LIMIT_REACHED` → Shows report limit reached
- ✅ `INSUFFICIENT_CREDITS` → Shows low credits message
- ✅ `BEFORE_AFTER_JOB_IN_PROGRESS` → Shows "already running" state
- ✅ `EVENT_DATE_TOO_OLD` → Shows inline date error

### 6. Limit Enforcement

- **UsageIndicator component** (`src/components/UsageIndicator.tsx`):
  - Already tracks `usage.raw_extractions_used` vs `limits.raw_extractions_limit`
  - Already tracks `usage.ai_quick_reports_used` vs `limits.quick_reports`
  - Disables buttons when limits reached
  - Shows upgrade prompt when limit reached

- **All tool pages**:
  - Use `hasReachedLimit()` to check limits
  - Use `UsageIndicator` component to display usage
  - Disable extract/generate buttons when limits reached

### 7. Credits Enforcement

- **All tool pages**:
  - Disable Generate when `credits_balance < selected_report_cost`
  - Show "Not enough credits" when applicable
  - Show low credit warning when `credits <= 20`

### 8. Security

- ✅ **Tier is NEVER sent in API requests**
  - Verified: No API functions send `tier` in request body
  - Backend reads tier from DB based on token
  - Frontend only receives tier from `/me` endpoint

- ✅ **401 errors handled**:
  - All API functions handle 401 → redirect to login
  - `handleApiError()` throws `ApiResponseError` with `INVALID_TOKEN` code

### 9. Feature Visibility & Locking

- ✅ **All tools visible**:
  - Tools show "Pro" badge if locked
  - Clicking locked tool shows `LockedFeature` component
  - Before-After shows disabled for FREE/STARTER, enabled for PRO

- ✅ **Before-After lock**:
  - Uses `isBeforeAfterAvailable()` which checks `tier === 'PRO'`
  - Shows `LockedFeature` component with upgrade CTA
  - Handles `FEATURE_LOCKED_BEFORE_AFTER` error code

## Implementation Details

### Effective Tier Logic

The backend now handles tier expiry:
- If `tier_expires_at` is in the past → `tier = 'FREE'`, `tier_expired = true`
- If `tier_expires_at` is in the future → `tier = stored_tier`, `tier_expired = false`
- Frontend receives effective tier and displays accordingly

### Display Logic

```typescript
// TopBar shows: "Plan: Starter (expired)" if expired
getTierDisplayWithExpiry(userPlan) 
// Returns: "Starter (expired)" or "Starter" or "Free"

// PlanBilling shows:
// - Warning banner if expired
// - "Renew Plan" CTA instead of "Upgrade"
// - Amber styling for expired state
```

### Entitlements Usage

```typescript
// ReportTypeSelector uses:
canUseReportType(userPlan.entitlements, type)
// Which checks: entitlements.allowed_report_types.includes(type)

// Limit checks use:
hasReachedLimit(userPlan.entitlements, 'raw_extractions')
// Which checks: usage.raw_extractions >= limits.raw_extractions
```

## Testing Checklist

- [ ] FREE user sees "Plan: Free" in TopBar
- [ ] STARTER user with expired tier sees "Plan: Starter (expired)" in amber
- [ ] PRO user with expired tier sees "Plan: Pro (expired)" in amber
- [ ] Expired tier shows warning banner in PlanBilling
- [ ] Expired tier shows "Renew Plan" CTA instead of "Upgrade"
- [ ] Expired tier shows only QUICK report type available
- [ ] Expired tier shows FREE tier limits (5 extractions, 1 quick report)
- [ ] Before-After shows locked for expired STARTER/PRO users
- [ ] All error codes display correct messages
- [ ] Limits are enforced based on usage vs limits
- [ ] Credits are enforced correctly
- [ ] Tier is never sent in API requests

## Notes

1. **Backend Dependency**: Frontend relies on backend to return effective tier. If backend doesn't handle expiry, frontend will show incorrect tier.

2. **Entitlements**: Frontend uses `entitlements.allowed_report_types` directly from backend. Backend must return correct list based on effective tier.

3. **Limits**: Frontend uses `entitlements.limits` and `entitlements.usage` from backend. Backend must return correct values based on effective tier.

4. **Expiry Date**: Only shown if `expiry_date` exists. FREE tier has no expiry date.

5. **Stored Tier**: Used for display purposes only (showing "Your Starter plan has expired"). Not used for feature checks.

