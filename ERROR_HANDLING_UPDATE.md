# Frontend Error Handling Update

## Summary

The frontend has been updated to handle standardized backend error codes. The backend now uses a consistent format: `{ error_code, message }` for all error responses.

## Changes Made

### 1. Updated `src/lib/errorHandling.ts`

- Added `ErrorCode` enum with all standardized error codes
- Added helper functions to check error types:
  - `isTierEnforcementError()` - Checks for 403 tier errors
  - `isFeatureLockedError()` - Checks for feature locks
  - `isReportTypeNotAllowedError()` - Checks for report type restrictions
  - `isLimitReachedError()` - Checks for limit reached errors
  - `isAuthError()` - Checks for 401 authentication errors
  - `isCreditsError()` - Checks for 402 credits errors
  - `isRateLimitError()` - Checks for 429 rate limit errors
- Updated `getErrorMessage()` to use backend-provided messages
- Updated `parseBackendError()` to handle standardized format

### 2. Updated `src/lib/api.ts`

- Added centralized `handleApiError()` function that:
  - Parses standardized backend error format: `{ error_code, message }`
  - Maps HTTP status codes to appropriate error types
  - Throws `ApiResponseError` or `RateLimitError` as appropriate
- Updated key API functions to use centralized error handler:
  - `extractReviews()` - Play Store extraction
  - `generateReport()` - Play Store report generation
  - `extractYouTubeTrendSpotterData()` - YouTube Trend Spotter extraction
  - `generateYouTubeTrendReport()` - YouTube Trend Spotter report generation
  - `generateComparisonReport()` - App comparison report generation

## Standardized Error Codes

### Tier Enforcement (403)

| Error Code | When It Triggers | Frontend Message |
|------------|------------------|------------------|
| `REPORT_TYPE_NOT_ALLOWED` | User requests report type not in their tier | "Your plan only allows QUICK reports. Upgrade to access STANDARD/DEEP reports." |
| `AI_REPORT_LIMIT_REACHED` | FREE user used their 1 free AI report | "You've used your free AI report. Upgrade to generate more reports." |
| `RAW_EXTRACTION_LIMIT_REACHED` | FREE user hit 5 extraction limit | "You've reached your extraction limit (5) on this plan. Upgrade to continue." |
| `FEATURE_LOCKED_BEFORE_AFTER` | Non-PRO user tries Before-After mode | "Before-After analysis is available on Pro. Upgrade to access this feature." |

### Authentication (401)

| Error Code | When It Triggers | Frontend Message |
|------------|------------------|------------------|
| `TOKEN_REQUIRED` | No auth token | "Please log in to continue" |
| `INVALID_TOKEN` | Bad/expired token | "Session expired. Please log in again" |

### Credits (402)

| Error Code | When It Triggers | Frontend Message |
|------------|------------------|------------------|
| `INSUFFICIENT_CREDITS` | Not enough credits | "You need {X} credits but have {Y}. Buy more credits." |

### Rate Limiting (429)

| Error Code | When It Triggers | Frontend Message |
|------------|------------------|------------------|
| `RATE_LIMIT` | User cooldown (2 min) | "Please wait before extracting again" |
| `SERVER_BUSY` | Global limit hit | "Server busy. Try again in a moment" |
| `PLAYSTORE_RATE_LIMIT` | Play Store blocking | "Play Store is busy. Try again in a few minutes" |

### Not Found (404)

| Error Code | When It Triggers | Frontend Message |
|------------|------------------|------------------|
| `APP_NOT_FOUND` | Invalid app ID | "App not found. Check the URL" |
| `VIDEO_NOT_FOUND` | Invalid video ID | "Video not found. Check the URL" |
| `CHANNEL_NOT_FOUND` | Invalid channel ID | "Channel not found. Check the URL" |

## Usage in Components

### Handling Tier Errors

```typescript
import { ApiResponseError } from '@/lib/api'
import { ErrorCode, getErrorMessage, isTierEnforcementError, requiresUpgrade } from '@/lib/errorHandling'

try {
  await generateReport(payload)
} catch (err) {
  if (err instanceof ApiResponseError) {
    if (isTierEnforcementError(err)) {
      // Show upgrade CTA
      setError(getErrorMessage(err))
      setShowUpgradeModal(true)
    } else {
      setError(err.message)
    }
  } else {
    setError('An unexpected error occurred')
  }
}
```

### Handling Rate Limit Errors

```typescript
import { RateLimitError } from '@/lib/api'

try {
  await extractReviews(...)
} catch (err) {
  if (err instanceof RateLimitError) {
    // Show countdown timer
    setRateLimitError(err)
    setRetryAfter(err.retryAfterSeconds)
  } else {
    setError(err.message)
  }
}
```

## Remaining Work

The following API functions still need to be updated to use the centralized error handler:

1. `getGoogleMapsApiKey()` - API key retrieval
2. `saveGoogleMapsApiKey()` - API key saving
3. `deleteGoogleMapsApiKey()` - API key deletion
4. `testGoogleApiKey()` - API key testing
5. `extractYouTubePainPointData()` - Pain Point Miner extraction
6. `generateYouTubePainPointReport()` - Pain Point Miner report generation
7. `extractYouTubeContentDNAData()` - Content DNA extraction
8. `generateYouTubeContentDNAReport()` - Content DNA report generation
9. `extractGoogleMapsMarketData()` - Market Mapper extraction
10. `generateGoogleMapsMarketReport()` - Market Mapper report generation
11. `getUserPlan()` - User plan fetching
12. All API key management functions

## Testing

To test error handling:

1. **Tier Enforcement**: Try generating a DEEP report as a FREE user
2. **Limit Reached**: Try extracting data 6 times as a FREE user
3. **Rate Limiting**: Make rapid requests to trigger rate limit
4. **Authentication**: Use an expired token
5. **Credits**: Try generating a report with insufficient credits

## Notes

- Backend now provides standardized error messages, so frontend should use them directly
- Error messages are user-friendly and include upgrade CTAs where appropriate
- All errors are logged to console for debugging
- Error handling is consistent across all API calls

