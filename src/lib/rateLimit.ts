/**
 * Rate Limit Error Handling
 * Handles rate limit errors from backend with retry countdown
 */

export interface RateLimitError {
  error: 'RATE_LIMIT' | 'SERVER_BUSY' | 'PLAYSTORE_RATE_LIMIT'
  retry_after_seconds: number
}

export interface RateLimitInfo {
  type: 'RATE_LIMIT' | 'SERVER_BUSY' | 'PLAYSTORE_RATE_LIMIT'
  retryAfterSeconds: number
  message: string
}

/**
 * Check if an error is a rate limit error
 */
export function isRateLimitError(error: any): error is RateLimitError {
  return (
    error &&
    typeof error === 'object' &&
    (error.error === 'RATE_LIMIT' ||
      error.error === 'SERVER_BUSY' ||
      error.error === 'PLAYSTORE_RATE_LIMIT') &&
    typeof error.retry_after_seconds === 'number'
  )
}

/**
 * Parse rate limit error from API response
 */
export function parseRateLimitError(response: any): RateLimitInfo | null {
  if (!isRateLimitError(response)) {
    return null
  }

  const messages = {
    RATE_LIMIT: 'You\'ve made too many requests. Please wait before trying again.',
    SERVER_BUSY: 'Server is busy handling other requests. Please wait a moment.',
    PLAYSTORE_RATE_LIMIT: 'Play Store is rate-limiting requests. Try again in',
  }

  return {
    type: response.error,
    retryAfterSeconds: response.retry_after_seconds,
    message: messages[response.error] || 'Rate limit exceeded. Please wait.',
  }
}

/**
 * Format seconds into MM:SS countdown string
 */
export function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

