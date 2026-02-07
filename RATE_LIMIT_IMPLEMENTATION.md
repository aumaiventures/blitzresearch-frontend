# Rate Limit + Backoff Implementation

## Frontend Implementation ✅

### 1. Rate Limit Error Handling

**Files Created:**
- `src/lib/rateLimit.ts` - Rate limit utilities and types
- `src/components/RateLimitBanner.tsx` - UI component for displaying rate limit errors with countdown

**Files Updated:**
- `src/lib/api.ts` - Added `RateLimitError` class and handling for 429/409 responses
- `src/pages/playstore/BeforeAfterAnalysis.tsx` - Integrated rate limit handling

### 2. Features Implemented

✅ **Rate Limit Error Detection**
- Detects HTTP 429 and 409 status codes
- Parses backend error response: `{ error: "RATE_LIMIT" | "SERVER_BUSY" | "PLAYSTORE_RATE_LIMIT", retry_after_seconds: number }`
- Creates `RateLimitError` with error type and retry time

✅ **User-Friendly UI**
- `RateLimitBanner` component displays:
  - Color-coded banner (yellow for RATE_LIMIT, orange for SERVER_BUSY, red for PLAYSTORE_RATE_LIMIT)
  - Live countdown timer (MM:SS format)
  - "Retry Now" button that appears when countdown reaches 0
  - "Dismiss" button to hide the banner

✅ **Button Disable on Click**
- Extract button is disabled when `isExtracting` is true
- Shows spinner during extraction
- Prevents double-submit

✅ **Error Message Mapping**
- `RATE_LIMIT`: "You've made too many requests. Please wait before trying again."
- `SERVER_BUSY`: "Server is busy handling other requests. Please wait a moment."
- `PLAYSTORE_RATE_LIMIT`: "Play Store is rate-limiting requests. Try again in [countdown]"

### 3. Usage Example

```typescript
// In component:
const [rateLimitInfo, setRateLimitInfo] = useState<RateLimitInfo | null>(null)

try {
  await extractReviews(...)
} catch (err) {
  if (err instanceof RateLimitError) {
    setRateLimitInfo({
      type: err.errorType,
      retryAfterSeconds: err.retryAfterSeconds,
      message: err.message,
    })
  }
}

// In JSX:
{rateLimitInfo && (
  <RateLimitBanner
    rateLimitInfo={rateLimitInfo}
    onRetry={() => {
      setRateLimitInfo(null)
      handleExtract()
    }}
    onDismiss={() => setRateLimitInfo(null)}
  />
)}
```

## Backend Implementation Required

### 1. Per-User Rate Limit (Cooldown)

**Endpoint:** `/playstore-extract`

**Logic:**
```python
# Pseudo-code
last_extract_time = get_last_extract_time(user_id)
cooldown_seconds = 120  # 2 minutes

if last_extract_time and (now() - last_extract_time) < cooldown_seconds:
    return {
        "error": "RATE_LIMIT",
        "retry_after_seconds": cooldown_seconds - (now() - last_extract_time)
    }, 429

# Update last extract time
set_last_extract_time(user_id, now())
```

**Response Format:**
```json
{
  "error": "RATE_LIMIT",
  "retry_after_seconds": 90
}
```

### 2. Global Rate Limit (Protect IP)

**Logic:**
```python
# Pseudo-code
global_request_count = get_global_request_count()
max_requests_per_minute = 20

if global_request_count >= max_requests_per_minute:
    return {
        "error": "SERVER_BUSY",
        "retry_after_seconds": 30
    }, 429

increment_global_request_count()
```

**Response Format:**
```json
{
  "error": "SERVER_BUSY",
  "retry_after_seconds": 30
}
```

### 3. Backoff + Retry (Inside Backend)

**When Play Store returns 429:**

```python
# Pseudo-code
max_retries = 3
delays = [2, 5, 12]  # seconds

for attempt in range(max_retries):
    try:
        response = playstore_api.request(...)
        if response.status != 429:
            return response
    except RateLimitError:
        if attempt < max_retries - 1:
            wait_time = delays[attempt] + random_jitter()
            sleep(wait_time)
        else:
            # After all retries failed
            return {
                "error": "PLAYSTORE_RATE_LIMIT",
                "retry_after_seconds": 300  # 5 minutes
            }, 429
```

**Response Format:**
```json
{
  "error": "PLAYSTORE_RATE_LIMIT",
  "retry_after_seconds": 300
}
```

### 4. Error Mapping Fix

**Critical:** Only return "App not found" for true 404 cases.

**Current Issue:** Backend might be returning "App not found" for 429 errors.

**Fix:**
```python
if playstore_response.status == 429:
    # Retry with backoff
    # If still fails after retries, return PLAYSTORE_RATE_LIMIT
    return {"error": "PLAYSTORE_RATE_LIMIT", "retry_after_seconds": 300}, 429

if playstore_response.status == 404:
    # Only return "App not found" for true 404
    return {"error": "App not found"}, 404
```

## Testing Checklist

### Frontend Tests
- [ ] Rate limit banner displays correctly
- [ ] Countdown timer works
- [ ] "Retry Now" button appears when countdown reaches 0
- [ ] Extract button is disabled during extraction
- [ ] Error messages are user-friendly

### Backend Tests
- [ ] Per-user rate limit works (2 minute cooldown)
- [ ] Global rate limit works (20 requests/minute)
- [ ] Backoff retry works (3 attempts with delays)
- [ ] Error mapping is correct (429 → PLAYSTORE_RATE_LIMIT, not "App not found")

## Next Steps

1. **Apply to Other Tools**: Update BugHunter, HealthCheck, AppComparator with same rate limit handling
2. **Backend Implementation**: Implement the backend rate limiting logic
3. **Testing**: Test rate limit scenarios end-to-end
4. **Monitoring**: Add logging/metrics for rate limit hits

