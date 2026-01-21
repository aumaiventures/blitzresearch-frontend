# Before-After Extraction Payload Structure

## Frontend Payload Being Sent

When the user clicks "Extract Data (FREE)" in Before-After Analysis, the frontend sends the following payload to `/playstore-extract`:

```json
{
  "token": "user_auth_token",
  "app_url": "https://play.google.com/store/apps/details?id=...",
  "max_reviews": 2000,  // Total max reviews (max_reviews_per_period * 2)
  "analysis_mode": "before_after",
  "event_date": "2024-01-15",  // Format: YYYY-MM-DD
  "window_size": 30,  // Number of days before and after event_date
  "max_reviews_per_period": 1000  // Max reviews to extract per period (before OR after)
}
```

## Field Names (snake_case)

| Field Name | Type | Description | Example |
|------------|------|-------------|---------|
| `token` | string | User authentication token | `"abc123..."` |
| `app_url` | string | Full Play Store app URL | `"https://play.google.com/store/apps/details?id=com.example.app"` |
| `max_reviews` | number | Total max reviews to extract (for both periods combined) | `2000` |
| `analysis_mode` | string | Must be `"before_after"` | `"before_after"` |
| `event_date` | string | Event/update date in YYYY-MM-DD format | `"2024-01-15"` |
| `window_size` | number | Number of days before and after event_date | `30` |
| `max_reviews_per_period` | number | Max reviews to extract per period (before OR after) | `1000` |

## Expected Response Structure

The frontend expects the backend to return:

```json
{
  "reviews": [...],  // All reviews (if backend doesn't split)
  "app_title": "App Name",
  "global_stats": { "1": 10, "2": 20, "3": 30, "4": 40, "5": 50 },
  "sample_stats": { "1": 5, "2": 10, "3": 15, "4": 20, "5": 25 },
  "total_scraped": 2500,
  "clean_reviews": 2000,
  "duplicates": 500,
  "quality_score": 85,
  
  // OPTIONAL: If backend splits reviews, include these:
  "before_reviews": [...],  // Reviews before event_date
  "after_reviews": [...],   // Reviews after event_date
  "before_stats": { "1": 5, "2": 10, ... },
  "after_stats": { "1": 5, "2": 10, ... },
  "before_count": 1000,
  "after_count": 1000
}
```

## Frontend Fallback Logic

If the backend doesn't return `before_reviews` and `after_reviews`, the frontend will:
1. Take all reviews from `response.reviews`
2. Split them by comparing `Review_Date` with `event_date`
3. Reviews with `Review_Date < event_date` → `before_reviews`
4. Reviews with `Review_Date >= event_date` → `after_reviews`

## Current Issue

The backend is not returning `before_reviews` and `after_reviews` fields, so the frontend is trying to split them client-side. However, if `before_reviews` is empty, it means:
- Either the backend isn't extracting reviews before the event date
- Or the date comparison logic isn't working correctly
- Or the `event_date` format doesn't match what the backend expects

## Recommendation

The backend should:
1. Accept `event_date` in YYYY-MM-DD format
2. Extract reviews from `(event_date - window_size)` to `(event_date - 1 day)` for BEFORE
3. Extract reviews from `event_date` to `(event_date + window_size)` for AFTER
4. Return `before_reviews` and `after_reviews` arrays separately
5. Optionally return `before_count` and `after_count` for convenience

## Example Request

```bash
POST /playstore-extract
Content-Type: application/json

{
  "token": "user_token_here",
  "app_url": "https://play.google.com/store/apps/details?id=com.example.app",
  "max_reviews": 2000,
  "analysis_mode": "before_after",
  "event_date": "2024-01-15",
  "window_size": 30,
  "max_reviews_per_period": 1000
}
```
```

This should extract:
- BEFORE: Reviews from 2023-12-16 to 2024-01-14 (30 days before event)
- AFTER: Reviews from 2024-01-15 to 2024-02-14 (30 days after event)
- Max 1000 reviews per period (since max_reviews = 2000 total)

