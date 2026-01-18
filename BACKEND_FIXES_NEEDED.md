# Backend Fixes Needed for Pain Point Miner

## Issue 1: Region Parameter Not Used

**Problem:** Frontend sends `region` parameter but backend ignores it.

**Location:** `backend_code.py` line ~4136

**Current Code:**
```python
search_response = youtube.search().list(
    q=product,
    part='id,snippet',
    type='video',
    order='relevance',
    maxResults=20
    # ❌ Missing regionCode parameter
).execute()
```

**Fix Required:**
```python
# Add region to request parsing (around line 4102)
region = data.get('region', 'US')

# Add regionCode to search (around line 4136)
search_response = youtube.search().list(
    q=product,
    part='id,snippet',
    type='video',
    order='relevance',
    regionCode=region,  # ← ADD THIS
    maxResults=20
).execute()
```

## Issue 2: Comment Volume Exceeds Requested Amount

**Problem:** Backend fetches more comments than requested because it filters by keywords AFTER fetching.

**Location:** `backend_code.py` line ~4154-4181

**Current Behavior:**
- Requests 500 comments
- Fetches comments from videos (e.g., 25 per video for 20 videos = 500)
- Filters by complaint keywords (only ~10-20% match)
- Needs to fetch more to reach 500 matching comments
- Result: Fetches 3500+ comments to find 500 that match

**Current Code:**
```python
target_per_video = comment_volume // len(video_ids)  # e.g., 500/20 = 25

for video_id in video_ids:
    comments_response = youtube.commentThreads().list(
        maxResults=min(target_per_video, 100),  # Fetches 25 per video
        ...
    ).execute()
    
    # Filters AFTER fetching
    if word_count > 4 and any(keyword in comment_text.lower() for keyword in complaint_keywords):
        all_comments.append(...)
    
    if len(all_comments) >= comment_volume:
        break
```

**Potential Fix Options:**

**Option A: Fetch more per video initially (multiplier approach)**
```python
# Estimate that only 15% of comments match keywords
filter_ratio = 0.15
target_per_video = int((comment_volume / len(video_ids)) / filter_ratio)
target_per_video = min(target_per_video, 100)  # YouTube API max
```

**Option B: Stop when target reached, even if more fetched**
```python
# Current code already does this, but might need better estimation
# The issue is it doesn't estimate how many to fetch upfront
```

**Option C: Return all fetched comments, not just filtered ones**
```python
# If user wants 500 comments, return 500 total (not 500 filtered)
# But this defeats the purpose of filtering by complaint keywords
```

**Recommended Fix:**
Use Option A with a configurable filter ratio, or add a multiplier (e.g., fetch 3-5x the target to account for filtering).

## Verification

After fixes, verify:
1. Region filtering works (test with different regions)
2. Comment count matches requested volume (within reasonable margin, e.g., ±10%)
3. Comments are actually from the specified region

