/**
 * Backend error handling utilities for tier-aware UI
 * Matches standardized backend error format: { error_code, message }
 */

export interface BackendError {
  error_code: string
  message: string
}

/**
 * Standardized error codes from backend
 */
export enum ErrorCode {
  // Tier Enforcement (403)
  REPORT_TYPE_NOT_ALLOWED = 'REPORT_TYPE_NOT_ALLOWED',
  AI_REPORT_LIMIT_REACHED = 'AI_REPORT_LIMIT_REACHED',
  RAW_EXTRACTION_LIMIT_REACHED = 'RAW_EXTRACTION_LIMIT_REACHED',
  FEATURE_LOCKED_BEFORE_AFTER = 'FEATURE_LOCKED_BEFORE_AFTER',
  
  // Authentication (401)
  TOKEN_REQUIRED = 'TOKEN_REQUIRED',
  INVALID_TOKEN = 'INVALID_TOKEN',
  
  // Credits (402)
  INSUFFICIENT_CREDITS = 'INSUFFICIENT_CREDITS',
  
  // Rate Limiting (429)
  RATE_LIMIT = 'RATE_LIMIT',
  SERVER_BUSY = 'SERVER_BUSY',
  PLAYSTORE_RATE_LIMIT = 'PLAYSTORE_RATE_LIMIT',
  
  // Not Found (404)
  APP_NOT_FOUND = 'APP_NOT_FOUND',
  VIDEO_NOT_FOUND = 'VIDEO_NOT_FOUND',
  CHANNEL_NOT_FOUND = 'CHANNEL_NOT_FOUND',
  
  // Validation (400)
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  MISSING_FIELDS = 'MISSING_FIELDS',
  INVALID_URL = 'INVALID_URL',
  
  // Before-After Specific
  EVENT_DATE_TOO_OLD = 'EVENT_DATE_TOO_OLD',
  BEFORE_AFTER_JOB_IN_PROGRESS = 'BEFORE_AFTER_JOB_IN_PROGRESS',
  WINDOW_NOT_REACHED_WITHIN_LIMIT = 'WINDOW_NOT_REACHED_WITHIN_LIMIT',
}

/**
 * Check if error is a tier enforcement error (403)
 */
export function isTierEnforcementError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return (
    errorCode === ErrorCode.REPORT_TYPE_NOT_ALLOWED ||
    errorCode === ErrorCode.AI_REPORT_LIMIT_REACHED ||
    errorCode === ErrorCode.RAW_EXTRACTION_LIMIT_REACHED ||
    errorCode === ErrorCode.FEATURE_LOCKED_BEFORE_AFTER
  )
}

/**
 * Check if error is a feature lock error
 */
export function isFeatureLockedError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return errorCode === ErrorCode.FEATURE_LOCKED_BEFORE_AFTER
}

/**
 * Check if error is a report type not allowed error
 */
export function isReportTypeNotAllowedError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return errorCode === ErrorCode.REPORT_TYPE_NOT_ALLOWED
}

/**
 * Check if error is a limit reached error
 */
export function isLimitReachedError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return (
    errorCode === ErrorCode.AI_REPORT_LIMIT_REACHED ||
    errorCode === ErrorCode.RAW_EXTRACTION_LIMIT_REACHED
  )
}

/**
 * Check if error is an authentication error (401)
 */
export function isAuthError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return (
    errorCode === ErrorCode.TOKEN_REQUIRED ||
    errorCode === ErrorCode.INVALID_TOKEN
  )
}

/**
 * Check if error is a credits error (402)
 */
export function isCreditsError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return errorCode === ErrorCode.INSUFFICIENT_CREDITS
}

/**
 * Check if error is a rate limit error (429)
 */
export function isRateLimitError(error: any): boolean {
  if (!error) return false
  const errorCode = error.error_code || error.errorCode
  return (
    errorCode === ErrorCode.RATE_LIMIT ||
    errorCode === ErrorCode.SERVER_BUSY ||
    errorCode === ErrorCode.PLAYSTORE_RATE_LIMIT
  )
}

/**
 * Get user-friendly error message from backend error
 * Backend now provides standardized messages, so we use them directly
 */
export function getErrorMessage(error: any): string {
  if (!error) return 'An error occurred. Please try again.'
  
  // Backend provides standardized messages
  if (error.message) {
    return error.message
  }
  
  // Fallback to error_code-based messages if message not provided
  const errorCode = error.error_code || error.errorCode
  
  switch (errorCode) {
    case ErrorCode.REPORT_TYPE_NOT_ALLOWED:
      return "Your plan only allows QUICK reports. Upgrade to access STANDARD/DEEP reports."
    case ErrorCode.AI_REPORT_LIMIT_REACHED:
      return "You've used your free AI report. Upgrade to unlock more."
    case ErrorCode.RAW_EXTRACTION_LIMIT_REACHED:
      return "You've used all 5 free extractions. Upgrade to continue."
    case ErrorCode.FEATURE_LOCKED_BEFORE_AFTER:
      return "Before-After analysis is available on Pro. Upgrade to access this feature."
    case ErrorCode.TOKEN_REQUIRED:
      return "Please log in to continue"
    case ErrorCode.INVALID_TOKEN:
      return "Session expired. Please log in again"
    case ErrorCode.INSUFFICIENT_CREDITS:
      const creditsNeeded = error.credits_needed || error.creditsNeeded || 'X'
      const creditsHave = error.credits_have || error.creditsHave || 'Y'
      return `You need ${creditsNeeded} credits but have ${creditsHave}. Buy more credits.`
    case ErrorCode.RATE_LIMIT:
      return "Please wait before extracting again"
    case ErrorCode.SERVER_BUSY:
      return "Server busy. Try again in a moment"
    case ErrorCode.PLAYSTORE_RATE_LIMIT:
      return "Play Store is busy. Try again in a few minutes"
    case ErrorCode.APP_NOT_FOUND:
      return "App not found. Check the URL"
    case ErrorCode.VIDEO_NOT_FOUND:
      return "Video not found. Check the URL"
    case ErrorCode.CHANNEL_NOT_FOUND:
      return "Channel not found. Check the URL"
    default:
      // Try legacy error format
      if (error.error) return error.error
      if (typeof error === 'string') return error
      return 'An error occurred. Please try again.'
  }
}

/**
 * Get user-friendly error message for tier-related errors (legacy support)
 */
export function getTierErrorMessage(error: any, featureName?: string): string {
  const errorCode = error.error_code || error.errorCode
  
  if (errorCode === ErrorCode.FEATURE_LOCKED_BEFORE_AFTER) {
    return error.message || "Before-After analysis is available on Pro. Upgrade to access this feature."
  }
  
  if (errorCode === ErrorCode.REPORT_TYPE_NOT_ALLOWED) {
    return error.message || "Your plan only allows QUICK reports. Upgrade to access STANDARD/DEEP reports."
  }
  
  return getErrorMessage(error)
}

/**
 * Parse backend error from response
 * Backend now uses standardized format: { error_code, message }
 */
export function parseBackendError(response: any): BackendError | null {
  if (!response) return null
  
  // Try to parse JSON error
  if (typeof response === 'string') {
    try {
      const parsed = JSON.parse(response)
      return {
        error_code: parsed.error_code || parsed.errorCode || 'UNKNOWN_ERROR',
        message: parsed.message || parsed.error || response
      }
    } catch {
      return { error_code: 'PARSE_ERROR', message: response }
    }
  }
  
  // Already an object - standardize format
  if (typeof response === 'object') {
    return {
      error_code: response.error_code || response.errorCode || 'UNKNOWN_ERROR',
      message: response.message || response.error || 'An error occurred'
    }
  }
  
  return null
}

/**
 * Check if error requires upgrade CTA
 */
export function requiresUpgrade(error: any): boolean {
  return isTierEnforcementError(error) || isLimitReachedError(error)
}

