/**
 * Backend error handling utilities for tier-aware UI
 * Matches standardized backend error format: { error_code, message }
 */

export interface BackendError {
  error_code: string
  message: string
}

/**
 * User-friendly error structure with title, message, and optional CTA
 */
export interface UserFriendlyError {
  title: string
  message: string
  cta?: {
    label: string
    action: 'upgrade' | 'buy_credits' | 'retry' | 'close' | 'upgrade_landing' | 'view_schedules'
  }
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
  
  // Scheduler Specific
  FEATURE_LOCKED_PRO = 'FEATURE_LOCKED_PRO',
  SCHEDULE_LIMIT_REACHED = 'SCHEDULE_LIMIT_REACHED',
  INVALID_APP_URL = 'INVALID_APP_URL',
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
 * Get user-friendly error structure from backend error
 * Returns structured error with title, message, and optional CTA
 * @param error - Error object from backend
 * @param userTier - Optional user tier to help determine correct error message
 */
export function getUserFriendlyError(error: any, userTier?: 'FREE' | 'STARTER' | 'PRO'): UserFriendlyError {
  if (!error) {
    return {
      title: 'Report generation failed',
      message: 'Something went wrong while generating the report.\nPlease try again.',
      cta: { label: 'Retry', action: 'retry' }
    }
  }
  
  // If error is a string, try to detect error type from message
  if (typeof error === 'string') {
    const errorLower = error.toLowerCase()
    // Check for AI report limit reached
    if (errorLower.includes('free ai report') || errorLower.includes('ai report limit') || 
        errorLower.includes('used your free') || (userTier === 'FREE' && errorLower.includes('upgrade'))) {
      return {
        title: "You've used your free AI report",
        message: "Upgrade to generate more reports and unlock deeper insights.",
        cta: { label: 'Upgrade plan', action: 'upgrade_landing' }
      }
    }
    // Fallback to generic error
    return {
      title: 'Report generation failed',
      message: error,
      cta: { label: 'Retry', action: 'retry' }
    }
  }
  
  const errorCode = error.error_code || error.errorCode
  
  // If no error code but we have a message, try to detect from message content
  if (!errorCode && error.message) {
    const messageLower = error.message.toLowerCase()
    // Check for AI report limit reached
    if (messageLower.includes('free ai report') || messageLower.includes('ai report limit') || 
        messageLower.includes('used your free') || (userTier === 'FREE' && messageLower.includes('upgrade'))) {
      return {
        title: "You've used your free AI report",
        message: "Upgrade to generate more reports and unlock deeper insights.",
        cta: { label: 'Upgrade plan', action: 'upgrade_landing' }
      }
    }
  }
  
  // Map error codes to user-friendly messages
  switch (errorCode) {
    // A) Free user used their 1 AI report
    case ErrorCode.AI_REPORT_LIMIT_REACHED:
      return {
        title: "You've used your free AI report",
        message: "Upgrade to generate more reports and unlock deeper insights.",
        cta: { label: 'Upgrade plan', action: 'upgrade_landing' }
      }
    
    // D) Report complexity not allowed on current plan
    // For FREE users, this usually means they've used their free AI report
    case ErrorCode.REPORT_TYPE_NOT_ALLOWED:
      // Check if this is a FREE user (from error object or parameter)
      const isFreeUser = userTier === 'FREE' || error.tier === 'FREE' || error.message?.toLowerCase().includes('free')
      if (isFreeUser) {
        // FREE users see the AI report limit message
        return {
          title: "You've used your free AI report",
          message: "Upgrade to generate more reports and unlock deeper insights.",
          cta: { label: 'Upgrade plan', action: 'upgrade_landing' }
        }
      }
      // STARTER/PRO users see the report type message
      return {
        title: 'Upgrade to unlock deeper analysis',
        message: 'Your current plan supports basic AI reports.\nUpgrade to generate more in-depth insights.',
        cta: { label: 'Upgrade plan', action: 'upgrade' }
      }
    
    // B) Paid user has insufficient credits
    case ErrorCode.INSUFFICIENT_CREDITS:
      return {
        title: 'Not enough credits',
        message: 'You don\'t have enough credits to generate this report.\nTop up to continue.',
        cta: { label: 'Buy credits', action: 'buy_credits' }
      }
    
    // C) Tool locked (Before–After / Pro feature)
    case ErrorCode.FEATURE_LOCKED_BEFORE_AFTER:
      return {
        title: 'This is a Pro feature',
        message: 'Before–After analysis is available on the Pro plan.\nUpgrade to unlock this advanced capability.',
        cta: { label: 'Upgrade to Pro', action: 'upgrade' }
      }
    
    // D) Report complexity not allowed on current plan
    case ErrorCode.REPORT_TYPE_NOT_ALLOWED:
      return {
        title: 'Upgrade to unlock deeper analysis',
        message: 'Your current plan supports basic AI reports.\nUpgrade to generate more in-depth insights.',
        cta: { label: 'Upgrade plan', action: 'upgrade' }
      }
    
    // E) Free user reached extraction limit
    case ErrorCode.RAW_EXTRACTION_LIMIT_REACHED:
      return {
        title: "You've reached your free extraction limit",
        message: 'Upgrade to continue extracting data and generating insights.',
        cta: { label: 'Upgrade plan', action: 'upgrade' }
      }
    
    // F) Before–After event date too old
    case ErrorCode.EVENT_DATE_TOO_OLD:
      return {
        title: 'Date is too far in the past',
        message: 'This analysis works best for events in the last 60 days.\nTry a more recent date.'
      }
    
    // G) Before–After scan cap reached
    case ErrorCode.WINDOW_NOT_REACHED_WITHIN_LIMIT:
      return {
        title: "We couldn't reach the event window",
        message: 'There weren\'t enough reviews within the scan limit.\nTry a more recent date or smaller window.'
      }
    
    // Scheduler errors
    case ErrorCode.FEATURE_LOCKED_PRO:
      return {
        title: 'This is a Pro feature',
        message: 'Upgrade to Pro to unlock weekly monitoring.',
        cta: { label: 'Upgrade to Pro', action: 'upgrade_landing' }
      }
    case ErrorCode.SCHEDULE_LIMIT_REACHED:
      return {
        title: 'Schedule limit reached',
        message: 'You\'ve reached the maximum number of weekly monitors on Pro.',
        cta: { label: 'View schedules', action: 'view_schedules' }
      }
    case ErrorCode.INVALID_APP_URL:
      return {
        title: 'Invalid app URL',
        message: 'Please paste a valid Google Play app URL.'
      }
    
    // Before-After job in progress
    case ErrorCode.BEFORE_AFTER_JOB_IN_PROGRESS:
      return {
        title: 'Analysis in progress',
        message: error.message || 'A Before–After analysis is already running for this app.\nPlease wait for it to complete.'
      }
    
    // Authentication errors
    case ErrorCode.TOKEN_REQUIRED:
      return {
        title: 'Please log in',
        message: 'You need to log in to continue.'
      }
    case ErrorCode.INVALID_TOKEN:
      return {
        title: 'Session expired',
        message: 'Your session has expired. Please log in again.'
      }
    
    // Rate limiting
    case ErrorCode.RATE_LIMIT:
      return {
        title: 'Please wait',
        message: 'Please wait before extracting again.'
      }
    case ErrorCode.SERVER_BUSY:
      return {
        title: 'Server busy',
        message: 'Server busy. Try again in a moment.'
      }
    case ErrorCode.PLAYSTORE_RATE_LIMIT:
      return {
        title: 'Play Store is busy',
        message: 'Play Store is busy. Try again in a few minutes.'
      }
    
    // Not found errors
    case ErrorCode.APP_NOT_FOUND:
      return {
        title: 'App not found',
        message: 'App not found. Check the URL.'
      }
    case ErrorCode.VIDEO_NOT_FOUND:
      return {
        title: 'Video not found',
        message: 'Video not found. Check the URL.'
      }
    case ErrorCode.CHANNEL_NOT_FOUND:
      return {
        title: 'Channel not found',
        message: 'Channel not found. Check the URL.'
      }
    
    // H) Generic AI failure (fallback)
    default:
      // If backend provided a message, check if it's an AI report limit error
      if (error.message) {
        const messageLower = error.message.toLowerCase()
        // Check for AI report limit reached (for FREE users)
        if (messageLower.includes('free ai report') || messageLower.includes('ai report limit') || 
            messageLower.includes('used your free') || (userTier === 'FREE' && messageLower.includes('upgrade'))) {
          return {
            title: "You've used your free AI report",
            message: "Upgrade to generate more reports and unlock deeper insights.",
            cta: { label: 'Upgrade plan', action: 'upgrade_landing' }
          }
        }
        return {
          title: 'Report generation failed',
          message: error.message,
          cta: { label: 'Retry', action: 'retry' }
        }
      }
      // Try legacy error format
      if (error.error) {
        return {
          title: 'Report generation failed',
          message: error.error,
          cta: { label: 'Retry', action: 'retry' }
        }
      }
      if (typeof error === 'string') {
        return {
          title: 'Report generation failed',
          message: error,
          cta: { label: 'Retry', action: 'retry' }
        }
      }
      return {
        title: 'Report generation failed',
        message: 'Something went wrong while generating the report.\nPlease try again.',
        cta: { label: 'Retry', action: 'retry' }
      }
  }
}

/**
 * Get user-friendly error message from backend error (legacy string format)
 * @deprecated Use getUserFriendlyError() instead for structured errors
 */
export function getErrorMessage(error: any): string {
  const friendlyError = getUserFriendlyError(error)
  return `${friendlyError.title}\n\n${friendlyError.message}`
}

/**
 * Get user-friendly error message for tier-related errors (legacy support)
 * @deprecated Use getUserFriendlyError() instead
 */
export function getTierErrorMessage(error: any, featureName?: string): string {
  const friendlyError = getUserFriendlyError(error)
  return `${friendlyError.title}\n\n${friendlyError.message}`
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

