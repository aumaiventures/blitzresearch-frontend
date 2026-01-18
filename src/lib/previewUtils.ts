/**
 * Utility functions for generating preview data from extracted data
 * Used across all tools to create lightweight preview JSON
 */

export interface PreviewJson {
  count: number
  ratings_distribution?: Record<string, number>
  top_keywords?: string[]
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

  return {
    count: total,
    ratings_distribution: ratingDist,
    top_keywords: topKeywords,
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

  return {
    count: total,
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

  return {
    count: beforeTotal + afterTotal,
    change_summary: changeSummary,
  }
}

/**
 * Generate preview for YouTube Trend Spotter
 */
export function generateTrendSpotterPreview(
  videos: Array<{ title?: string; view_count?: number; comment_count?: number }>,
  comments: Array<{ text?: string }>
): PreviewJson {
  const videoCount = videos.length
  const commentCount = comments.length

  // Top keywords from video titles
  const titleWords: Record<string, number> = {}
  videos.forEach((v) => {
    if (v.title) {
      const words = v.title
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

  return {
    count: videoCount,
    comment_count: commentCount,
    top_keywords: topKeywords,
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
  const positive = comments.filter((c) => c.sentiment === 'positive').length
  const neutral = comments.filter((c) => c.sentiment === 'neutral').length
  const negative = comments.filter((c) => c.sentiment === 'negative').length

  // Get sample quotes from negative/complaint comments (more exciting than keywords)
  const sampleQuotes = comments
    .filter((c) => c.text && c.text.length > 30)
    .slice(0, 3)
    .map((c) => ({
      text: c.text!.substring(0, 120) + (c.text!.length > 120 ? '...' : ''),
    }))

  return {
    count: total,
    sentiment_breakdown: {
      positive_pct: Math.round((positive / total) * 100),
      neutral_pct: Math.round((neutral / total) * 100),
      negative_pct: Math.round((negative / total) * 100),
    },
    sample_quotes: sampleQuotes,
  }
}

/**
 * Generate preview for YouTube Content DNA Mapper
 */
export function generateContentDNAPreview(
  videos: Array<{ title?: string; view_count?: number }>
): PreviewJson {
  const total = videos.length
  if (total === 0) {
    return { count: 0 }
  }

  // Extract content themes from titles
  const themes: Record<string, number> = {}
  videos.forEach((v) => {
    if (v.title) {
      const words = v.title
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

  return {
    count: total,
    top_keywords: topKeywords,
  }
}

/**
 * Generate preview for Google Maps Market Mapper
 */
export function generateMarketMapperPreview(
  places: Array<{ name?: string; rating?: number; user_ratings_total?: number }>
): PreviewJson {
  const total = places.length
  if (total === 0) {
    return { count: 0 }
  }

  // Average rating
  const avgRating =
    places.reduce((sum, p) => sum + (p.rating || 0), 0) / total || 0

  // Total reviews
  const totalReviews = places.reduce((sum, p) => sum + (p.user_ratings_total || 0), 0)

  return {
    count: total,
    avg_rating: avgRating,
    total_reviews: totalReviews,
  }
}

/**
 * Generate preview for Play Store App Comparator
 */
export function generateAppComparatorPreview(
  apps: Array<{ app_title?: string; reviews?: Array<{ rating?: number }> }>
): PreviewJson {
  const appCount = apps.length
  if (appCount === 0) {
    return { count: 0 }
  }

  // Calculate average ratings per app
  const appRatings = apps.map((app) => {
    const reviews = app.reviews || []
    const avg =
      reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length || 0
    return {
      name: app.app_title || 'Unknown',
      rating: avg,
    }
  })

  return {
    count: appCount,
    app_ratings: appRatings,
  }
}

