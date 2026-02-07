/**
 * Utility functions for generating preview data from extracted data
 * Used across all tools to create lightweight preview JSON
 */

export interface PreviewJson {
  count: number
  ratings_distribution?: Record<string, number>
  top_keywords?: string[]
  headline_signals?: string[]
  sample_quotes?: Array<{ text: string; rating?: number }>
  sentiment_breakdown?: {
    positive_pct: number
    neutral_pct: number
    negative_pct: number
  }
  top_issues?: Array<{ label: string }>
  change_summary?: string
  [key: string]: any
}

/**
 * Generate preview for Play Store Health Check
 */
export function generateHealthCheckPreview(
  reviews: Array<{ rating?: number; review_text?: string }>,
  appTitle: string,
  sampleStats?: { rating_distribution?: Record<number, number> }
): PreviewJson {
  const total = reviews.length
  if (total === 0) {
    return { count: 0 }
  }

  // Rating distribution
  const ratingDist: Record<string, number> = {}
  for (let i = 1; i <= 5; i++) {
    ratingDist[i.toString()] = 0
  }
  reviews.forEach((r) => {
    if (r.rating) {
      ratingDist[r.rating.toString()] = (ratingDist[r.rating.toString()] || 0) + 1
    }
  })

  // Sentiment breakdown
  const positive = (ratingDist['4'] || 0) + (ratingDist['5'] || 0)
  const neutral = ratingDist['3'] || 0
  const negative = (ratingDist['1'] || 0) + (ratingDist['2'] || 0)

  // Top keywords (simple word frequency)
  const wordFreq: Record<string, number> = {}
  reviews.forEach((r) => {
    if (r.review_text) {
      const words = r.review_text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 4)
      words.forEach((w) => {
        wordFreq[w] = (wordFreq[w] || 0) + 1
      })
    }
  })
  const topKeywords = Object.entries(wordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word)

  // Sample quotes
  const sampleQuotes = reviews
    .filter((r) => r.review_text && r.review_text.length > 20)
    .slice(0, 3)
    .map((r) => ({
      text: r.review_text!.substring(0, 100) + (r.review_text!.length > 100 ? '...' : ''),
      rating: r.rating,
    }))

  const avgRating =
    reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / total || 0

  const headlineSignals = [
    `Avg rating in sample: ${avgRating.toFixed(2)}★`,
    `${Math.round((positive / total) * 100)}% positive (4–5★) · ${Math.round((negative / total) * 100)}% negative (1–2★)`,
    topKeywords.length > 0 ? `Recurring terms: ${topKeywords.slice(0, 3).join(', ')}` : 'Recurring terms: (not enough signal yet)',
  ]

  return {
    count: total,
    ratings_distribution: ratingDist,
    top_keywords: topKeywords,
    headline_signals: headlineSignals,
    sample_quotes: sampleQuotes,
    sentiment_breakdown: {
      positive_pct: Math.round((positive / total) * 100),
      neutral_pct: Math.round((neutral / total) * 100),
      negative_pct: Math.round((negative / total) * 100),
    },
  }
}

/**
 * Generate preview for Play Store Bug Hunter
 */
export function generateBugHunterPreview(
  reviews: Array<{ rating?: number; review_text?: string }>,
  appTitle: string
): PreviewJson {
  const total = reviews.length
  if (total === 0) {
    return { count: 0 }
  }

  // Focus on negative reviews (1-2 stars)
  const negativeReviews = reviews.filter((r) => r.rating && r.rating <= 2)

  // Extract issue keywords from negative reviews
  const issueKeywords: Record<string, number> = {}
  negativeReviews.forEach((r) => {
    if (r.review_text) {
      const words = r.review_text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 4)
      words.forEach((w) => {
        issueKeywords[w] = (issueKeywords[w] || 0) + 1
      })
    }
  })

  // Get sample quotes from negative reviews (more exciting than keywords)
  const sampleQuotes = negativeReviews
    .filter((r) => r.review_text && r.review_text.length > 30)
    .slice(0, 3)
    .map((r) => ({
      text: r.review_text!.substring(0, 120) + (r.review_text!.length > 120 ? '...' : ''),
      rating: r.rating,
    }))

  const topIssueWords = Object.entries(issueKeywords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w)

  const headlineSignals = [
    `${negativeReviews.length.toLocaleString()} negative reviews (${total > 0 ? Math.round((negativeReviews.length / total) * 100) : 0}%)`,
    topIssueWords.length > 0 ? `Most repeated issue words: ${topIssueWords.slice(0, 3).join(', ')}` : 'Most repeated issue words: (not enough signal yet)',
    'Preview shows real sample complaints. Full report clusters issues + prioritizes fixes.',
  ]

  return {
    count: total,
    top_keywords: topIssueWords,
    headline_signals: headlineSignals,
    sample_quotes: sampleQuotes,
    negative_count: negativeReviews.length,
    negative_pct: total > 0 ? Math.round((negativeReviews.length / total) * 100) : 0,
  }
}

/**
 * Generate preview for Play Store Before-After Analysis
 */
export function generateBeforeAfterPreview(
  beforeReviews: Array<{ rating?: number; review_text?: string }>,
  afterReviews: Array<{ rating?: number; review_text?: string }>
): PreviewJson {
  const beforeTotal = beforeReviews.length
  const afterTotal = afterReviews.length

  // Calculate average ratings
  const beforeAvg =
    beforeReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / beforeTotal || 0
  const afterAvg =
    afterReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / afterTotal || 0

  const change = afterAvg - beforeAvg
  const changeSummary = change > 0
    ? `Sentiment improved by ${change.toFixed(1)} stars after the update`
    : change < 0
    ? `Sentiment declined by ${Math.abs(change).toFixed(1)} stars after the update`
    : 'No significant change in sentiment'

  const negPct = (revs: Array<{ rating?: number }>, totalCount: number) => {
    if (totalCount <= 0) return 0
    const neg = revs.filter(r => (r.rating || 0) > 0 && (r.rating || 0) <= 2).length
    return Math.round((neg / totalCount) * 100)
  }

  const beforeNegPct = negPct(beforeReviews, beforeTotal)
  const afterNegPct = negPct(afterReviews, afterTotal)

  const sampleBefore = beforeReviews
    .filter(r => r.review_text && r.review_text.length > 30)
    .slice(0, 2)
    .map(r => ({ text: r.review_text!.substring(0, 140) + (r.review_text!.length > 140 ? '...' : ''), rating: r.rating }))
  const sampleAfter = afterReviews
    .filter(r => r.review_text && r.review_text.length > 30)
    .slice(0, 2)
    .map(r => ({ text: r.review_text!.substring(0, 140) + (r.review_text!.length > 140 ? '...' : ''), rating: r.rating }))

  const headlineSignals = [
    `Sample: ${beforeTotal} before + ${afterTotal} after`,
    `Avg rating: ${beforeAvg.toFixed(2)}★ → ${afterAvg.toFixed(2)}★ (Δ ${change >= 0 ? '+' : ''}${change.toFixed(2)})`,
    `Negative share (1–2★): ${beforeNegPct}% → ${afterNegPct}%`,
  ]

  return {
    count: beforeTotal + afterTotal,
    change_summary: changeSummary,
    headline_signals: headlineSignals,
    before_avg: beforeAvg,
    after_avg: afterAvg,
    delta_avg: change,
    before_count: beforeTotal,
    after_count: afterTotal,
    before_negative_pct: beforeNegPct,
    after_negative_pct: afterNegPct,
    before_sample_quotes: sampleBefore,
    after_sample_quotes: sampleAfter,
  }
}

/**
 * Generate preview for YouTube Trend Spotter
 */
export function generateTrendSpotterPreview(
  videos: Array<any>,
  comments: Array<{ text?: string }>
): PreviewJson {
  const videoCount = videos.length
  const commentCount = comments.length

  const getTitle = (v: any): string | undefined => v?.title || v?.Video_Title
  const getViews = (v: any): number => {
    const raw = v?.view_count ?? v?.Views ?? v?.views
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }

  // Top keywords from video titles
  const titleWords: Record<string, number> = {}
  videos.forEach((v) => {
    const title = getTitle(v)
    if (title) {
      const words = title
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3)
      words.forEach((w) => {
        titleWords[w] = (titleWords[w] || 0) + 1
      })
    }
  })

  const topKeywords = Object.entries(titleWords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word)

  const topVideos = [...videos]
    .sort((a, b) => getViews(b) - getViews(a))
    .slice(0, 3)
    .map((v) => ({
      title: getTitle(v) || 'Untitled',
      views: getViews(v),
      channel: v?.channel || v?.Channel_Name,
    }))

  const sampleQuotes = comments
    .map((c) => (c.text || '').trim())
    .filter((t) => t.length >= 40)
    .slice(0, 3)
    .map((t) => ({ text: t }))

  return {
    count: videoCount,
    comment_count: commentCount,
    top_keywords: topKeywords,
    top_videos: topVideos,
    sample_quotes: sampleQuotes,
  }
}

/**
 * Generate preview for YouTube Pain Point Miner
 */
export function generatePainPointPreview(
  comments: Array<{ text?: string; sentiment?: string }>
): PreviewJson {
  const total = comments.length
  if (total === 0) {
    return { count: 0 }
  }

  const NEG_WORDS = [
    'hate','worst','terrible','awful','scam','fraud','broken','bug','crash','crashes','lag','slow','delay',
    'doesnt work','doesn’t work','not working','failed','error','issue','problem','refund','waste','useless',
    'annoying','garbage','bad','angry'
  ]
  const POS_WORDS = ['love','great','amazing','awesome','good','helpful','best','nice','perfect','worked','works','excellent']

  const inferSentiment = (text: string): 'positive' | 'neutral' | 'negative' => {
    const t = text.toLowerCase()
    const negHits = NEG_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
    const posHits = POS_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
    if (negHits > posHits && negHits > 0) return 'negative'
    if (posHits > negHits && posHits > 0) return 'positive'
    return 'neutral'
  }

  // Extract pain point keywords
  const painKeywords: Record<string, number> = {}
  comments.forEach((c) => {
    if (c.text) {
      const words = c.text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 4)
      words.forEach((w) => {
        painKeywords[w] = (painKeywords[w] || 0) + 1
      })
    }
  })

  // Sentiment breakdown
  const labeled = comments.map((c) => ({
    text: c.text || '',
    sentiment: (c.sentiment as any) || (c.text ? inferSentiment(c.text) : 'neutral'),
  }))

  const positive = labeled.filter((c) => c.sentiment === 'positive').length
  const neutral = labeled.filter((c) => c.sentiment === 'neutral').length
  const negative = labeled.filter((c) => c.sentiment === 'negative').length

  // Get sample quotes from negative/complaint comments (more exciting than keywords)
  const negativeFirst = labeled
    .filter((c) => c.text && c.text.length > 30)
    .sort((a, b) => {
      const score = (s: string) => {
        const t = s.toLowerCase()
        const negHits = NEG_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
        const posHits = POS_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
        return negHits - posHits
      }
      return score(b.text) - score(a.text)
    })

  const sampleQuotes = negativeFirst
    .slice(0, 3)
    .map((c) => ({
      text: c.text!.substring(0, 120) + (c.text!.length > 120 ? '...' : ''),
    }))

  const topKeywords = Object.entries(painKeywords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w)

  const headlineSignals = [
    `${Math.round((negative / total) * 100)}% negative · ${Math.round((neutral / total) * 100)}% neutral · ${Math.round((positive / total) * 100)}% positive`,
    topKeywords.length > 0 ? `Most repeated pain words: ${topKeywords.slice(0, 3).join(', ')}` : 'Most repeated pain words: (not enough signal yet)',
    'Preview shows real comment snippets. Full report groups pains into themes + recommendations.',
  ]

  return {
    count: total,
    sentiment_breakdown: {
      positive_pct: Math.round((positive / total) * 100),
      neutral_pct: Math.round((neutral / total) * 100),
      negative_pct: Math.round((negative / total) * 100),
    },
    top_keywords: topKeywords,
    headline_signals: headlineSignals,
    sample_quotes: sampleQuotes,
  }
}

/**
 * Generate preview for YouTube Content DNA Mapper
 */
export function generateContentDNAPreview(
  videos: Array<any>
): PreviewJson {
  const total = videos.length
  if (total === 0) {
    return { count: 0 }
  }

  const getTitle = (v: any): string | undefined => v?.title || v?.Video_Title
  const getViews = (v: any): number => {
    const raw = v?.view_count ?? v?.Views ?? v?.views
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }

  // Extract content themes from titles
  const themes: Record<string, number> = {}
  videos.forEach((v) => {
    const title = getTitle(v)
    if (title) {
      const words = title
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3)
      words.forEach((w) => {
        themes[w] = (themes[w] || 0) + 1
      })
    }
  })

  const topKeywords = Object.entries(themes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word)

  const topVideos = [...videos]
    .sort((a, b) => getViews(b) - getViews(a))
    .slice(0, 3)
    .map((v) => ({
      title: getTitle(v) || 'Untitled',
      views: getViews(v),
    }))

  const sampleTitles = videos
    .map(v => (getTitle(v) || '').trim())
    .filter(t => t.length > 0)
    .slice(0, 5)

  const headlineSignals = [
    `${total} videos sampled`,
    topKeywords.length > 0 ? `Recurring themes: ${topKeywords.slice(0, 3).join(', ')}` : 'Recurring themes: (not enough signal yet)',
    topVideos.length > 0 ? `Most viewed: ${topVideos[0].views.toLocaleString()} views` : 'Most viewed: (unknown)',
  ]

  return {
    count: total,
    top_keywords: topKeywords,
    headline_signals: headlineSignals,
    top_videos: topVideos,
    sample_titles: sampleTitles,
  }
}

/**
 * Generate preview for Google Maps Market Mapper
 */
export function generateMarketMapperPreview(
  places: Array<any>
): PreviewJson {
  const total = places.length
  if (total === 0) {
    return { count: 0 }
  }

  const getName = (p: any): string => p?.name || p?.Name || 'Unknown'
  const getRating = (p: any): number => {
    const raw = p?.rating ?? p?.Rating
    const n = typeof raw === 'number' ? raw : parseFloat(String(raw || 0))
    return Number.isFinite(n) ? n : 0
  }
  const getReviews = (p: any): number => {
    const raw = p?.user_ratings_total ?? p?.User_Ratings_Total ?? p?.reviews
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }

  // Average rating
  const avgRating =
    places.reduce((sum, p) => sum + getRating(p), 0) / total || 0

  // Total reviews
  const totalReviews = places.reduce((sum, p) => sum + getReviews(p), 0)

  const categoryFreq: Record<string, number> = {}
  places.forEach(p => {
    const types: string[] = p?.types || p?.Types || []
    types.forEach((t: string) => {
      if (!t) return
      categoryFreq[t] = (categoryFreq[t] || 0) + 1
    })
  })
  const topCategories = Object.entries(categoryFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([t]) => t.replace(/_/g, ' '))

  const topPlaces = [...places]
    .sort((a, b) => getReviews(b) - getReviews(a))
    .slice(0, 3)
    .map((p) => ({
      name: getName(p),
      rating: getRating(p),
      reviews: getReviews(p),
    }))

  const headlineSignals = [
    `${total} places scanned`,
    `Avg rating: ${avgRating.toFixed(2)}★ across ${totalReviews.toLocaleString()} total reviews`,
    topCategories.length > 0 ? `Most common categories: ${topCategories.slice(0, 3).join(', ')}` : 'Most common categories: (unknown)',
  ]

  return {
    count: total,
    avg_rating: avgRating,
    total_reviews: totalReviews,
    top_categories: topCategories,
    top_places: topPlaces,
    headline_signals: headlineSignals,
  }
}

/**
 * Generate preview for Play Store App Comparator
 */
export function generateAppComparatorPreview(
  apps: Array<any>
): PreviewJson {
  const appCount = apps.length
  if (appCount === 0) {
    return { count: 0 }
  }

  const appMetrics = apps.map((app) => {
    const reviews = (app.reviews || app.Reviews || []) as Array<any>
    const getRating = (r: any) => {
      const raw = r?.rating ?? r?.Rating
      const n = typeof raw === 'number' ? raw : parseFloat(String(raw || 0))
      return Number.isFinite(n) ? n : 0
    }
    const avg = reviews.reduce((sum, r) => sum + getRating(r), 0) / (reviews.length || 1)
    return {
      name: app.app_title || app.name || app.Name || 'Unknown',
      rating: Number.isFinite(avg) ? avg : 0,
      review_count: reviews.length,
    }
  })

  const sorted = [...appMetrics].sort((a, b) => b.rating - a.rating)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const max = best?.rating ?? 0
  const min = worst?.rating ?? 0

  const headlineSignals = [
    `${appCount} apps compared`,
    best ? `Best avg rating: ${best.name} (${best.rating.toFixed(2)}★)` : 'Best avg rating: (unknown)',
    `Rating spread: ${min.toFixed(2)}★ – ${max.toFixed(2)}★`,
  ]

  return {
    count: appCount,
    app_ratings: appMetrics,
    headline_signals: headlineSignals,
  }
}

/**
 * Generate preview for YouTube Format Miner
 */
export function generateFormatMinerPreview(
  videos: Array<any>,
  creators?: Array<any>,
  mode: 'topic' | 'creator' = 'topic'
): PreviewJson {
  const total = videos.length
  if (total === 0) {
    return { count: 0 }
  }

  const getTitle = (v: any): string | undefined => v?.title || v?.Video_Title || v?.video_title
  const getViews = (v: any): number => {
    const raw = v?.view_count ?? v?.Views ?? v?.views
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }
  const getLikes = (v: any): number => {
    const raw = v?.like_count ?? v?.Likes ?? v?.likes
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }
  const getChannel = (v: any): string | undefined => v?.channel || v?.Channel_Name || v?.channel_name

  // Extract format keywords from titles
  const formatKeywords: Record<string, number> = {}
  videos.forEach((v) => {
    const title = getTitle(v)
    if (title) {
      const words = title
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3)
      words.forEach((w) => {
        formatKeywords[w] = (formatKeywords[w] || 0) + 1
      })
    }
  })

  const topKeywords = Object.entries(formatKeywords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word)

  // Top performing videos
  const topVideos = [...videos]
    .sort((a, b) => getViews(b) - getViews(a))
    .slice(0, 5)
    .map((v) => ({
      title: getTitle(v) || 'Untitled',
      views: getViews(v),
      likes: getLikes(v),
      channel: getChannel(v),
    }))

  // Top creators (if available)
  const topCreators = creators
    ? [...creators]
        .sort((a, b) => (b.subscriber_count || 0) - (a.subscriber_count || 0))
        .slice(0, 3)
        .map((c) => ({
          name: c.channel_name || c.name || 'Unknown',
          subscribers: c.subscriber_count || 0,
          video_count: c.video_count || 0,
        }))
    : []

  // Calculate engagement metrics
  const avgViews = topVideos.reduce((sum, v) => sum + v.views, 0) / (topVideos.length || 1)
  const totalViews = topVideos.reduce((sum, v) => sum + v.views, 0)

  const headlineSignals = [
    `${total} videos analyzed`,
    topVideos.length > 0 ? `Top video: ${topVideos[0].views.toLocaleString()} views` : 'Top video: (unknown)',
    topKeywords.length > 0 ? `Recurring format words: ${topKeywords.slice(0, 3).join(', ')}` : 'Recurring format words: (analyzing...)',
    mode === 'topic' ? 'Preview shows top performers. Full report reveals format patterns + hooks + thumbnail strategies.' : 'Preview shows creator patterns. Full report reveals content DNA + winning strategies.',
  ]

  return {
    count: total,
    top_keywords: topKeywords,
    headline_signals: headlineSignals,
    top_videos: topVideos,
    top_creators: topCreators,
    avg_views: avgViews,
    total_views: totalViews,
    mode,
  }
}

/**
 * Generate preview for YouTube Audience Signal Miner
 */
export function generateAudienceSignalMinerPreview(
  comments: Array<any>,
  videos?: Array<any>
): PreviewJson {
  const total = comments.length
  if (total === 0) {
    return { count: 0 }
  }

  const getCommentText = (c: any): string => c?.text || c?.Comment_Text || c?.comment_text || ''
  const getLikes = (c: any): number => {
    const raw = c?.like_count ?? c?.Likes ?? c?.likes
    const n = typeof raw === 'number' ? raw : parseInt(String(raw || 0), 10)
    return Number.isFinite(n) ? n : 0
  }

  // Sentiment inference
  const NEG_WORDS = [
    'hate','worst','terrible','awful','scam','fraud','broken','bug','crash','crashes','lag','slow','delay',
    'doesnt work','doesn\'t work','not working','failed','error','issue','problem','refund','waste','useless',
    'annoying','garbage','bad','angry','disappointed','frustrated','complaint'
  ]
  const POS_WORDS = ['love','great','amazing','awesome','good','helpful','best','nice','perfect','worked','works','excellent','thanks','thank']

  const inferSentiment = (text: string): 'positive' | 'neutral' | 'negative' => {
    const t = text.toLowerCase()
    const negHits = NEG_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
    const posHits = POS_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
    if (negHits > posHits && negHits > 0) return 'negative'
    if (posHits > negHits && posHits > 0) return 'positive'
    return 'neutral'
  }

  // Extract pain point keywords from comments
  const painKeywords: Record<string, number> = {}
  comments.forEach((c) => {
    const text = getCommentText(c)
    if (text) {
      const words = text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 4)
      words.forEach((w) => {
        painKeywords[w] = (painKeywords[w] || 0) + 1
      })
    }
  })

  const topKeywords = Object.entries(painKeywords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w)

  // Sentiment breakdown
  const labeled = comments.map((c) => ({
    text: getCommentText(c),
    sentiment: (c.sentiment as any) || (getCommentText(c) ? inferSentiment(getCommentText(c)) : 'neutral'),
    likes: getLikes(c),
  }))

  const positive = labeled.filter((c) => c.sentiment === 'positive').length
  const neutral = labeled.filter((c) => c.sentiment === 'neutral').length
  const negative = labeled.filter((c) => c.sentiment === 'negative').length

  // Get sample quotes - prioritize negative/complaint comments (more exciting)
  const negativeFirst = labeled
    .filter((c) => c.text && c.text.length > 30)
    .sort((a, b) => {
      const score = (s: string) => {
        const t = s.toLowerCase()
        const negHits = NEG_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
        const posHits = POS_WORDS.reduce((acc, w) => acc + (t.includes(w) ? 1 : 0), 0)
        return negHits - posHits
      }
      return score(b.text) - score(a.text)
    })

  const sampleQuotes = negativeFirst
    .slice(0, 4)
    .map((c) => ({
      text: c.text.substring(0, 120) + (c.text.length > 120 ? '...' : ''),
      likes: c.likes,
    }))

  // Top liked comments
  const topLiked = [...labeled]
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 2)
    .map((c) => ({
      text: c.text.substring(0, 100) + (c.text.length > 100 ? '...' : ''),
      likes: c.likes,
    }))

  const headlineSignals = [
    `${total.toLocaleString()} comments analyzed`,
    `${Math.round((negative / total) * 100)}% negative · ${Math.round((neutral / total) * 100)}% neutral · ${Math.round((positive / total) * 100)}% positive`,
    topKeywords.length > 0 ? `Most repeated pain words: ${topKeywords.slice(0, 3).join(', ')}` : 'Most repeated pain words: (analyzing...)',
    'Preview shows real comment snippets. Full report groups pains into themes + FAQs + recommendations.',
  ]

  return {
    count: total,
    sentiment_breakdown: {
      positive_pct: Math.round((positive / total) * 100),
      neutral_pct: Math.round((neutral / total) * 100),
      negative_pct: Math.round((negative / total) * 100),
    },
    top_keywords: topKeywords,
    headline_signals: headlineSignals,
    sample_quotes: sampleQuotes,
    top_liked_comments: topLiked,
    videos_scanned: videos?.length || 0,
  }
}

