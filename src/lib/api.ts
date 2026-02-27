import { ErrorCode, getErrorMessage, parseBackendError } from './errorHandling'

// Fail fast in production if API URL is not configured
const BASE_URL_ENV = import.meta.env.VITE_API_BASE_URL

// Helper to check if we're on localhost/private network (safe to use fallback)
function isLocalOrPrivateHost(): boolean {
  if (typeof window === 'undefined') return true // Server-side, assume safe
  const hostname = window.location.hostname
  return hostname === 'localhost' || 
         hostname === '127.0.0.1' ||
         hostname.startsWith('192.168.') ||
         hostname.startsWith('10.') ||
         hostname.startsWith('172.') ||
         hostname.includes('.local')
}

// Only throw error if we're on a public domain (actual production) without env var
// Don't check import.meta.env.PROD because it's true even in local preview builds
if (!BASE_URL_ENV && typeof window !== 'undefined' && !isLocalOrPrivateHost()) {
  throw new Error('VITE_API_BASE_URL environment variable is required in production')
}

const BASE_URL = BASE_URL_ENV || 'https://blitz-research-hosting.replit.app'

// Debug: Check environment variable (dev only)
if (import.meta.env.DEV) {
  if (!BASE_URL_ENV) {
    console.warn('⚠️ VITE_API_BASE_URL not set, using fallback URL for development only')
  }
  console.log('🔍 API Base URL:', BASE_URL)
  console.log('🔍 VITE_API_BASE_URL env var:', BASE_URL_ENV || '(not set, using fallback)')
}

/**
 * Custom error class for rate limit errors
 */
export class RateLimitError extends Error {
  constructor(
    public readonly errorType: 'RATE_LIMIT' | 'SERVER_BUSY' | 'PLAYSTORE_RATE_LIMIT',
    public readonly retryAfterSeconds: number,
    message: string
  ) {
    super(message)
    this.name = 'RateLimitError'
  }
}

/**
 * Structured backend error with a stable code + message.
 * Used for UI guardrails (e.g. EVENT_DATE_TOO_OLD, BEFORE_AFTER_JOB_IN_PROGRESS).
 * Backend now uses standardized format: { error_code, message }
 */
export class ApiResponseError extends Error {
  constructor(
    public readonly errorCode: string,
    message: string,
    public readonly status?: number
  ) {
    super(message)
    this.name = 'ApiResponseError'
  }
}

/**
 * Centralized error handler for API responses
 * Parses standardized backend error format: { error_code, message }
 */
async function handleApiError(response: Response, context: string = 'API request'): Promise<never> {
  const status = response.status
  let errorData: any = {}
  
  try {
    const text = await response.text()
    if (text) {
      errorData = JSON.parse(text)
    }
  } catch {
    // If parsing fails, use empty object
  }
  
  // Backend now uses standardized format: { error_code, message }
  const errorCode = errorData.error_code || errorData.errorCode
  const errorMessage = errorData.message || errorData.error || `HTTP ${status} error`
  
  // Handle specific status codes according to backend standards
  switch (status) {
    case 401:
      // Authentication errors
      if (errorCode === ErrorCode.TOKEN_REQUIRED || errorCode === ErrorCode.INVALID_TOKEN) {
        throw new ApiResponseError(errorCode, getErrorMessage({ error_code: errorCode, message: errorMessage }), status)
      }
      throw new ApiResponseError(ErrorCode.INVALID_TOKEN, 'Session expired. Please log in again', status)
    
    case 402:
      // Credits errors
      if (errorCode === ErrorCode.INSUFFICIENT_CREDITS) {
        const creditsNeeded = errorData.credits_needed || errorData.creditsNeeded
        const creditsHave = errorData.credits_have || errorData.creditsHave
        const message = creditsNeeded && creditsHave 
          ? `You need ${creditsNeeded} credits but have ${creditsHave}. Buy more credits.`
          : errorMessage
        throw new ApiResponseError(errorCode, message, status)
      }
      throw new ApiResponseError(ErrorCode.INSUFFICIENT_CREDITS, errorMessage, status)
    
    case 403:
      // Tier enforcement errors
      if (errorCode === ErrorCode.REPORT_TYPE_NOT_ALLOWED ||
          errorCode === ErrorCode.AI_REPORT_LIMIT_REACHED ||
          errorCode === ErrorCode.RAW_EXTRACTION_LIMIT_REACHED ||
          errorCode === ErrorCode.FEATURE_LOCKED_BEFORE_AFTER) {
        throw new ApiResponseError(errorCode, errorMessage, status)
      }
      throw new ApiResponseError(errorCode || 'FEATURE_LOCKED', errorMessage, status)
    
    case 404:
      // Not found errors
      if (errorCode === ErrorCode.APP_NOT_FOUND ||
          errorCode === ErrorCode.VIDEO_NOT_FOUND ||
          errorCode === ErrorCode.CHANNEL_NOT_FOUND) {
        throw new ApiResponseError(errorCode, errorMessage, status)
      }
      throw new ApiResponseError(ErrorCode.APP_NOT_FOUND, errorMessage || `${context} not found`, status)
    
    case 429:
      // Rate limit errors
      const retryAfterHeader = response.headers.get('retry-after')
      const retryAfterFromHeader = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN
      const retryAfterSeconds = errorData.retry_after_seconds || 
                                errorData.retry_after || 
                                errorData.retryAfterSeconds ||
                                (Number.isFinite(retryAfterFromHeader) ? retryAfterFromHeader : 120)
      
      if (errorCode === ErrorCode.RATE_LIMIT || 
          errorCode === ErrorCode.SERVER_BUSY || 
          errorCode === ErrorCode.PLAYSTORE_RATE_LIMIT) {
        const errorType = errorCode === ErrorCode.SERVER_BUSY ? 'SERVER_BUSY' :
                          errorCode === ErrorCode.PLAYSTORE_RATE_LIMIT ? 'PLAYSTORE_RATE_LIMIT' : 'RATE_LIMIT'
        throw new RateLimitError(errorType, retryAfterSeconds, errorMessage)
      }
      
      // Fallback for legacy rate limit responses
      throw new RateLimitError('RATE_LIMIT', retryAfterSeconds, errorMessage || 'Rate limit exceeded. Please wait before trying again.')
    
    default:
      // Other errors - use standardized format if available
      if (errorCode) {
        throw new ApiResponseError(errorCode, errorMessage, status)
      }
      throw new Error(`${context} failed (${status}): ${errorMessage}`)
  }
}

export interface VerifyTokenResponse {
  valid: boolean
  credits_remaining: number
  tier?: 'FREE' | 'STARTER' | 'PRO'
  entitlements?: {
    features?: Record<string, boolean>
    allowed_report_types?: ('QUICK' | 'STANDARD' | 'DEEP')[]
    limits?: Record<string, number>
    usage?: Record<string, number>
  }
  expiry_date?: string | null
}

export interface UserPlanResponse {
  tier: 'FREE' | 'STARTER' | 'PRO' // Effective tier (FREE if expired)
  credits_balance: number
  entitlements: {
    features: Record<string, boolean>
    allowed_report_types: ('QUICK' | 'STANDARD' | 'DEEP')[]
    limits: Record<string, number>
    usage: Record<string, number>
  }
  expiry_date?: string | null // tier_expires_at from backend
  tier_expired?: boolean // true if tier has expired
  stored_tier?: 'FREE' | 'STARTER' | 'PRO' // Original tier from DB (before expiry check)
  /** Set by backend when user completes first extraction; used for onboarding. */
  first_extraction_done?: boolean
  /** Free tier: true when user has used their 1 AI report. */
  free_ai_report_used?: boolean
}

// API Key Management
export interface ApiKeyStatus {
  google_maps?: {
    has_key: boolean
    masked_key?: string // e.g., "AIza...X9pK" (first 4 + last 4 chars)
    last_updated?: string // ISO date string
  }
  youtube?: {
    has_key: boolean
    masked_key?: string // e.g., "AIza...X9pK" (first 4 + last 4 chars)
    last_updated?: string // ISO date string
  }
}

/**
 * Helper function to check if Google API key exists (checks both Maps and YouTube since it's the same key)
 */
export function hasGoogleApiKey(apiKeyStatus: ApiKeyStatus | null): boolean {
  if (!apiKeyStatus) return false
  return (apiKeyStatus.google_maps?.has_key ?? false) || (apiKeyStatus.youtube?.has_key ?? false)
}

/**
 * Helper function to get masked Google API key (checks both Maps and YouTube)
 */
export function getMaskedGoogleApiKey(apiKeyStatus: ApiKeyStatus | null): string | undefined {
  if (!apiKeyStatus) return undefined
  return apiKeyStatus.google_maps?.masked_key || apiKeyStatus.youtube?.masked_key
}

export interface SaveApiKeyResponse {
  success: boolean
  message?: string
  masked_key?: string
}

export interface TestApiKeyResponse {
  ok: boolean
  error_code?: string
  message?: string
}

/**
 * Test Google API key immediately (server-side).
 * Backend may implement either:
 * - POST /me/api-keys/google/test
 * - POST /me/api-keys/google-maps/test
 * This client tries the canonical endpoint first, then falls back.
 */
export async function testGoogleApiKey(token: string, apiKey?: string): Promise<TestApiKeyResponse> {
  const tryUrls = [`${BASE_URL}/me/api-keys/google/test`, `${BASE_URL}/me/api-keys/google-maps/test`]
  let lastErr: unknown = null

  for (const url of tryUrls) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(apiKey ? { api_key: apiKey } : {}),
      })

      if (response.status === 404) {
        lastErr = new Error('Test endpoint not found')
        continue
      }
      if (response.status === 401) throw new Error('Invalid token')
      const data: any = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          error_code: data.error_code || data.error || 'TEST_FAILED',
          message: data.message || data.error || 'API key test failed',
        }
      }
      return {
        ok: !!(data.ok ?? true),
        error_code: data.error_code,
        message: data.message,
      }
    } catch (err) {
      lastErr = err
    }
  }

  if (lastErr instanceof Error) {
    return { ok: false, error_code: 'TEST_ENDPOINT_MISSING', message: lastErr.message }
  }
  return { ok: false, error_code: 'TEST_ENDPOINT_MISSING', message: 'Test endpoint not available' }
}

export async function getApiKeyStatus(token: string): Promise<ApiKeyStatus> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) throw new Error('Failed to fetch API key status')
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while fetching API key status.')
  }
}

export async function saveGoogleMapsApiKey(token: string, apiKey: string): Promise<SaveApiKeyResponse> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/google-maps`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ api_key: apiKey }),
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to save API key' }))
      throw new Error(error.error || 'Failed to save API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while saving API key.')
  }
}

export async function deleteGoogleMapsApiKey(token: string): Promise<{ success: boolean; message?: string }> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/google-maps`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to delete API key' }))
      throw new Error(error.error || 'Failed to delete API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while deleting API key.')
  }
}

// Fetch full API key (for script loading only - use securely)
export async function getGoogleMapsApiKey(token: string): Promise<{ api_key: string }> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/google-maps`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to fetch API key' }))
      throw new Error(error.error || 'Failed to fetch API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while fetching API key.')
  }
}

// YouTube API Key Management
export async function saveYouTubeApiKey(token: string, apiKey: string): Promise<SaveApiKeyResponse> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/youtube`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ api_key: apiKey }),
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to save API key' }))
      throw new Error(error.error || 'Failed to save API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while saving API key.')
  }
}

export async function deleteYouTubeApiKey(token: string): Promise<{ success: boolean; message?: string }> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/youtube`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to delete API key' }))
      throw new Error(error.error || 'Failed to delete API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while deleting API key.')
  }
}

export async function getYouTubeApiKey(token: string): Promise<{ api_key: string }> {
  try {
    const response = await fetch(`${BASE_URL}/me/api-keys/youtube`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Failed to fetch API key' }))
      throw new Error(error.error || 'Failed to fetch API key')
    }
    
    return response.json()
  } catch (err) {
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while fetching API key.')
  }
}

export interface ExtractReviewsResponse {
  reviews: Review[]
  app_title: string
  global_stats: RatingDistribution
  sample_stats?: RatingDistribution
  total_scraped: number
  clean_reviews: number
  duplicates: number
  quality_score: number
  // Before–After specific fields
  before_reviews?: Review[]
  after_reviews?: Review[]
  before_stats?: RatingDistribution
  after_stats?: RatingDistribution
  before_count?: number
  after_count?: number
  // Guardrail warnings / optional work info (before_after)
  warning_code?: string
  warning?: { warning_code: string; message?: string }
  scanned_reviews_count?: number
  event_age_days?: number
  reached_before_window?: boolean
  reached_after_window?: boolean
}

export interface Review {
  Review_Text: string
  User_Name: string
  Thumbs_Up: number
  Review_Date: string
  Rating: number
}

export interface RatingDistribution {
  '1': number
  '2': number
  '3': number
  '4': number
  '5': number
}

export interface GenerateReportPayload {
  token: string
  app_name: string
  total_reviews: number
  analysis_mode: 'bug_hunter' | 'health_check' | 'before_after' | 'diy'
  global_rating_distribution: RatingDistribution
  sample_rating_distribution: RatingDistribution
  one_star_reviews: Review[]
  mixed_reviews: Review[]
  five_star_reviews: Review[]
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
  // Before–After specific fields
  before_one_star_reviews?: Review[]
  before_mixed_reviews?: Review[]
  before_five_star_reviews?: Review[]
  after_one_star_reviews?: Review[]
  after_mixed_reviews?: Review[]
  after_five_star_reviews?: Review[]
  before_sample_rating_distribution?: RatingDistribution
  after_sample_rating_distribution?: RatingDistribution
}

export interface GenerateReportResponse {
  report: string // HTML string
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE' // Dataset size bucket
  base_credits?: number // Original tier cost (10, 15, or 20)
  credits_used?: number // Final calculated cost (base or base + 10)
  // Before–After specific (returned by backend for correct header rendering)
  analysis_mode?: 'bug_hunter' | 'health_check' | 'before_after' | 'diy'
  before_reviews_count?: number
  after_reviews_count?: number
  sample_total?: number
  event_date?: string
  window_size?: number
}

export interface AppData {
  name: string
  total_reviews: number
  global_rating_distribution: RatingDistribution
  sample_rating_distribution: RatingDistribution
  negative_reviews: Review[]
  positive_reviews: Review[]
  mixed_reviews: Review[]
}

export interface GenerateComparisonReportPayload {
  token: string
  apps: AppData[]
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
}

export interface GenerateComparisonReportResponse {
  report: string // Markdown or HTML string
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE'
  base_credits?: number
  credits_used?: number
}

export interface CompareAppsPayload {
  token: string
  apps: Array<{
    name: string
    total_reviews: number
    global_rating_distribution: RatingDistribution
    sample_rating_distribution: RatingDistribution
    negative_reviews: Review[]
    positive_reviews: Review[]
    mixed_reviews: Review[]
  }>
}

export interface CompareAppsResponse {
  report: string // Markdown or HTML string
  credits_remaining: number
}

export interface ApiError {
  error: string
  credits_needed?: number
}

export interface ApiCodedError {
  error_code?: string
  message?: string
  warning_code?: string
  warning?: { warning_code: string; message?: string }
}

// Verify token
// SECURITY: HIGH-F01 - Token is now sent in POST body instead of URL query string
export async function verifyToken(token: string): Promise<VerifyTokenResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/verify-token`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token }),
  })

  if (response.status === 401) {
    throw new Error('Invalid token')
  }

  if (!response.ok) {
    throw new Error('Connection error')
  }

  return response.json()
}

// Get user plan and entitlements
export async function getUserPlan(token: string): Promise<UserPlanResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/me`
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })

    if (response.status === 401) {
      throw new Error('Invalid token. Please log in again.')
    }

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Failed to fetch user plan (${response.status}): ${errorText || 'Unknown error'}`)
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred while fetching user plan.')
  }
}

// Extract reviews
export async function extractReviews(
  token: string,
  app_url: string,
  max_reviews: number,
  analysis_mode?: 'before_after' | 'bug_hunter' | 'health_check' | 'diy',
  event_date?: string,
  window_size?: number,
  max_reviews_per_period?: number // For before_after mode
): Promise<ExtractReviewsResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/playstore-extract`
  
  const payload: any = {
    token,
    app_url,
    max_reviews,
  }
  
  // Add Before–After specific fields
  if (analysis_mode === 'before_after' && event_date && window_size) {
    payload.analysis_mode = 'before_after'
    payload.event_date = event_date
    payload.window_size = window_size
    // Backend respects max_reviews_per_period parameter (default 1000)
    // Always send this parameter - backend will use it to limit each period
    // Example: max_reviews_per_period: 100 will get 100 reviews per period
    if (max_reviews_per_period !== undefined && max_reviews_per_period !== null) {
      payload.max_reviews_per_period = max_reviews_per_period
    } else {
      // Default to 1000 if not provided (matches backend default)
      payload.max_reviews_per_period = 1000
    }
  }
  
  if (import.meta.env.DEV) {
    console.log('Calling extraction endpoint:', url)
    console.log('📤 [Before-After Extraction] Full Payload:', JSON.stringify(payload, null, 2))
    console.log('Payload fields:', { 
      token: token.substring(0, 10) + '...', 
      app_url, 
      max_reviews,
      analysis_mode,
      event_date,
      window_size,
    })
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (import.meta.env.DEV) {
      console.log('Response status:', response.status)
      console.log('Response headers:', Object.fromEntries(response.headers.entries()))
    }

    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors) - may not have standardized format
    if (response.status === 400) {
        try {
          const data: any = await response.json().catch(() => ({}))
          // Backend standardized format: { error_code, message }
          if (data?.error_code) {
            throw new ApiResponseError(
              String(data.error_code),
              String(data.message || data.error || 'Invalid request'),
              400
            )
          }
          // Legacy format fallback
          const error: ApiError = data
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
    }
      }
      
      // Use centralized error handler for all other errors
      await handleApiError(response, 'Extraction')
    }

    const data = await response.json()
    if (import.meta.env.DEV) {
      console.log('Extraction successful, received data:', { 
        reviewCount: data.reviews?.length,
        app_title: data.app_title 
      })
    }
    return data
  } catch (err) {
    if (import.meta.env.DEV) {
      console.error('Extraction error:', err)
      console.error('🔍 Backend URL being used:', url)
      console.error('🔍 Full error details:', {
        name: err instanceof Error ? err.name : 'Unknown',
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      })
    }
    
    if (err instanceof TypeError && err.message.includes('fetch')) {
      // More detailed network error message
      const errorMsg = err.message.includes('Failed to fetch') 
        ? `Failed to connect to backend at ${BASE_URL}. This could mean:\n1. The backend server is down\n2. The URL is incorrect\n3. CORS is blocking the request\n4. Your internet connection is down\n\nPlease check the browser console for more details.`
        : `Network error: ${err.message}. Please check your connection and verify the backend URL: ${BASE_URL}`
      throw new Error(errorMsg)
    }
    if (err instanceof Error) {
      throw err
    }
    throw new Error('An unexpected error occurred during extraction.')
  }
}

// Generate report
export async function generateReport(
  payload: GenerateReportPayload
): Promise<GenerateReportResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/playstore-single`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  // Handle non-OK responses using centralized error handler
  if (!response.ok) {
    // Special handling for 413 (payload too large)
    if (response.status === 413) {
      try {
        const error: any = await response.json().catch(() => ({}))
        if (error?.error_code) {
          throw new ApiResponseError(
            String(error.error_code),
            String(error.message || error.error || 'Dataset too large'),
            413
          )
        }
        throw new Error(error.error || 'Dataset too large. Please narrow your selection or generate multiple reports.')
      } catch (err) {
        if (err instanceof ApiResponseError || err instanceof Error) throw err
        throw new Error('Dataset too large')
      }
    }
    
    // Use centralized error handler for all other errors
    await handleApiError(response, 'Report generation')
  }

  return response.json()
}

// App Comparator interfaces
export interface AppComparatorApp {
  name: string
  total_reviews: number
  global_rating_distribution: RatingDistribution
  sample_rating_distribution: RatingDistribution
  negative_reviews: Review[]
  positive_reviews: Review[]
  mixed_reviews: Review[]
}

export interface GenerateComparisonReportPayload {
  token: string
  apps: AppComparatorApp[]
}

export interface GenerateComparisonReportResponse {
  report: string // Markdown or HTML
  credits_remaining: number
}

// Generate comparison report
export async function generateComparisonReport(
  payload: GenerateComparisonReportPayload
): Promise<GenerateComparisonReportResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/playstore-compare`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  // Handle non-OK responses using centralized error handler
  if (!response.ok) {
    // Special handling for 400 (validation errors)
  if (response.status === 400) {
      try {
        const error: any = await response.json().catch(() => ({}))
        if (error?.error_code) {
          throw new ApiResponseError(
            String(error.error_code),
            String(error.message || error.error || 'Invalid request'),
            400
          )
        }
    throw new Error(error.error || 'Invalid request')
      } catch (err) {
        if (err instanceof ApiResponseError || err instanceof Error) throw err
        throw new Error('Invalid request')
      }
  }

    // Use centralized error handler for all other errors
    await handleApiError(response, 'App comparison report generation')
  }

  return response.json()
}

// YouTube Trend Spotter interfaces
export interface YouTubeVideo {
  Video_Title: string
  Channel_Name: string
  Views: number
  Subscribers: number
  Viral_Score: number
  Published_Date: string
  Days_Ago: number
  Likes: number
  Comments: number
  Video_URL: string
}

export interface YouTubeComment {
  Comment_Text: string
  Likes: number
  Video_Title: string
  Video_ID?: string
  Video_URL?: string
}

export interface YouTubeTrendSpotterDataResponse {
  csv_data: YouTubeVideo[]
  comments_csv_data: YouTubeComment[]
  stats: {
    videos_found: number
    comments_collected: number
    topic: string
    timeframe: number
    region: string
  }
}

export interface YouTubeTrendSpotterPayload {
  token: string
  youtube_api_key: string
  topic: string
  timeframe: number
  region: string
  videos?: YouTubeVideo[]
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
}

export interface YouTubeTrendSpotterResponse {
  report: string // Markdown or HTML string
  csv_data: YouTubeVideo[]
  comments_csv_data: YouTubeComment[]
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE'
  base_credits?: number
  credits_used?: number
  stats: {
    videos_analyzed: number
    comments_analyzed: number
    topic: string
    timeframe: number
    region: string
  }
}

// Extract YouTube trend data (FREE)
export async function extractYouTubeTrendData(
  token: string,
  youtube_api_key: string,
  topic: string,
  timeframe: number,
  region: string
): Promise<YouTubeTrendSpotterDataResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-trend-spotter-data`
  
  if (import.meta.env.DEV) {
    console.log('🔍 [Trend Spotter] Calling endpoint:', url)
    console.log('🔍 [Trend Spotter] Payload:', {
      token: token.substring(0, 10) + '...',
      api_key: youtube_api_key.substring(0, 4) + '...',
      topic,
      timeframe,
      region,
    })
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token,
        api_key: youtube_api_key,
        topic,
        timeframe,
        region,
      }),
    })

    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
    if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
    }
      }
      
      // Use centralized error handler for all other errors
      await handleApiError(response, 'YouTube Trend Spotter extraction')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) {
      throw err
    }
    throw new Error('An unexpected error occurred during extraction.')
  }
}

// Generate YouTube trend report (PAID - 10 credits)
export async function generateYouTubeTrendReport(
  payload: YouTubeTrendSpotterPayload
): Promise<YouTubeTrendSpotterResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-trend-spotter`
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: payload.token,
        api_key: payload.youtube_api_key,
        topic: payload.topic,
        timeframe: payload.timeframe,
        region: payload.region,
        videos: payload.videos, // Include videos if provided
      }),
    })

    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
    if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
    }
    }

      // Use centralized error handler for all other errors
      await handleApiError(response, 'YouTube Trend Spotter report generation')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) {
      throw err
    }
    throw new Error('An unexpected error occurred during report generation.')
  }
}

// YouTube Pain Point Miner interfaces
// Free extraction response for Pain Point Miner (supports both topic and video mode)
export interface YouTubePainPointMinerDataResponse {
  videos?: YouTubeVideo[]
  comments?: YouTubeComment[]
  csv_data?: YouTubePainPointComment[]
  // Some backends may return TrendSpotter-style keys
  comments_csv_data?: YouTubeComment[]
  videos_csv_data?: YouTubeVideo[]
  stats: {
    videos_found?: number
    comments_collected: number
  }
  mode: 'topic' | 'video'
  video_title?: string
  video_channel?: string
}

export interface YouTubePainPointMinerPayload {
  token: string
  api_key: string
  mode: 'topic' | 'video'
  product?: string // Required when mode === 'topic'
  video_url?: string // Required when mode === 'video'
  comment_volume: number
  region?: string
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
}

export interface YouTubePainPointComment {
  Comment_Text: string
  Likes: number
  Video_Title: string
  Video_URL: string
}

export interface YouTubePainPointMinerResponse {
  report: string // Markdown string
  csv_data: YouTubePainPointComment[]
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE'
  base_credits?: number
  credits_used?: number
  stats: {
    comments_analyzed: number
    pain_points_found: number
    avg_likes: number
  }
}

// Extract Pain Point Miner data (FREE) - supports both topic and video mode
export async function extractYouTubePainPointMinerData(
  token: string,
  youtube_api_key: string,
  mode: 'topic' | 'video',
  product?: string,
  video_url?: string,
  comment_volume?: number,
  timeframe?: number,
  region?: string
): Promise<YouTubePainPointMinerDataResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-pain-point-miner-data`
  
  if (import.meta.env.DEV) {
    console.log('🔍 [Pain Point Miner Data] Extracting data:', {
      mode,
      product: product?.substring(0, 20) + '...',
      video_url: video_url?.substring(0, 30) + '...',
      comment_volume,
    })
  }
  
  try {
    const payload: any = {
      token,
      api_key: youtube_api_key,
      mode,
      comment_volume: comment_volume || 500,
    }
    
    if (mode === 'topic') {
      if (!product) {
        throw new Error('Product/topic is required for topic mode')
      }
      payload.product = product
      if (timeframe) payload.timeframe = timeframe
      if (region) payload.region = region
    } else if (mode === 'video') {
      if (!video_url) {
        throw new Error('Video URL is required for video mode')
      }
      payload.video_url = video_url
    }
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
    
    if (response.status === 400) {
      const error: ApiError = await response.json()
      throw new Error(error.error || 'Invalid request')
    }
    
    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
      if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
          throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
    }
      }
      
      // For 403, check if it's a tier enforcement error before assuming API quota error
    if (response.status === 403) {
        try {
          const errorData: any = await response.json().catch(() => ({}))
          // Backend standardized format: { error_code, message }
          if (errorData?.error_code) {
            // Check if it's a tier enforcement error
            if (errorData.error_code === 'RAW_EXTRACTION_LIMIT_REACHED' ||
                errorData.error_code === 'AI_REPORT_LIMIT_REACHED' ||
                errorData.error_code === 'REPORT_TYPE_NOT_ALLOWED' ||
                errorData.error_code === 'FEATURE_LOCKED_BEFORE_AFTER') {
              throw new ApiResponseError(
                String(errorData.error_code),
                String(errorData.message || 'Feature not available on your plan'),
                403
              )
            }
            // Other 403 errors (like API quota) use the error code
            throw new ApiResponseError(
              String(errorData.error_code),
              String(errorData.message || 'Access denied'),
              403
            )
          }
          // Legacy format - assume API quota error
      throw new Error('YouTube API quota exceeded or not enabled')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Access denied')
        }
      }
      
      // Use centralized error handler for all other errors
      await handleApiError(response, 'Pain Point Miner extraction')
    }
    
    const data = await response.json()

    const isVideoRow = (row: any) =>
      !!row &&
      (row.Video_Title !== undefined ||
        row.Channel_Name !== undefined ||
        row.Views !== undefined ||
        row.title !== undefined ||
        row.channel !== undefined ||
        row.channelTitle !== undefined)

    const isCommentRow = (row: any) =>
      !!row &&
      (row.Comment_Text !== undefined ||
        row.comment_text !== undefined ||
        row.text !== undefined ||
        row.Comment !== undefined)

    const pickArray = (candidates: any[], predicate: (row: any) => boolean) => {
      for (const cand of candidates) {
        if (!Array.isArray(cand) || cand.length === 0) continue
        if (cand.some(predicate)) return cand
      }
      return []
    }

    const rawVideos = pickArray([data.videos, data.videos_csv_data, data.csv_data], isVideoRow)
    const rawComments = pickArray(
      [data.comments, data.comments_data, data.comments_csv_data, data.commentsCsvData, data.csv_data],
      isCommentRow
    )

    const rawPainPointCsv = Array.isArray(data.csv_data) ? data.csv_data : []
    const painPointCsvLooksLikeComments = rawPainPointCsv.some(isCommentRow)
    
    return {
      videos: rawVideos,
      videos_csv_data: Array.isArray(data.videos_csv_data) ? data.videos_csv_data : undefined,
      comments: rawComments,
      comments_csv_data: Array.isArray(data.comments_csv_data) ? data.comments_csv_data : undefined,
      // Keep `csv_data` for backward compatibility: if it looks like comment rows, expose it; otherwise empty
      csv_data: painPointCsvLooksLikeComments ? rawPainPointCsv : [],
      stats: {
        videos_found: data.stats?.videos_found || (mode === 'video' ? 1 : 0),
        comments_collected:
          data.stats?.comments_collected ||
          (Array.isArray(rawComments) ? rawComments.length : 0) ||
          (painPointCsvLooksLikeComments ? rawPainPointCsv.length : 0) ||
          0,
      },
      mode: data.mode || mode,
      video_title: data.video_title,
      video_channel: data.video_channel,
    }
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) {
      throw err
    }
    throw new Error('An unexpected error occurred during extraction.')
  }
}

// Generate YouTube Pain Point Miner report (PAID - 25 credits)
export async function generateYouTubePainPointReport(
  payload: YouTubePainPointMinerPayload
): Promise<YouTubePainPointMinerResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-pain-point-miner`
  
  if (import.meta.env.DEV) {
    console.log('🔍 [Pain Point Miner] Calling endpoint:', url)
    console.log('🔍 [Pain Point Miner] Payload:', {
      token: payload.token.substring(0, 10) + '...',
      api_key: payload.api_key.substring(0, 4) + '...',
      mode: payload.mode,
      product: payload.product,
      video_url: payload.video_url,
      comment_volume: payload.comment_volume,
      region: payload.region || 'US',
    })
    console.warn('⚠️ [Pain Point Miner] Backend Issues:')
    console.warn('  1. Region parameter is sent but backend does NOT use it (needs regionCode in search)')
    console.warn('  2. Comment volume may exceed requested amount due to keyword filtering')
  }
  
  try {
    // Build request body based on mode
    const requestBody: any = {
      token: payload.token,
      api_key: payload.api_key,
      mode: payload.mode,
      comment_volume: payload.comment_volume,
      region: payload.region || 'US',
    }
    
    // Add mode-specific fields
    if (payload.mode === 'topic' && payload.product) {
      requestBody.product = payload.product
    } else if (payload.mode === 'video' && payload.video_url) {
      requestBody.video_url = payload.video_url
    }
    
    if (import.meta.env.DEV) {
      console.log('📤 [Pain Point Miner] Request body:', {
        mode: requestBody.mode,
        product: requestBody.product,
        video_url: requestBody.video_url,
        comment_volume: requestBody.comment_volume,
      })
    }
    
    let response: Response
    try {
      // Try with mode: 'cors' explicitly to get better error messages
      response = await fetch(url, {
      method: 'POST',
        mode: 'cors',
        credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    })
    } catch (fetchError: any) {
      // Handle CORS errors specifically
      if (fetchError.message?.includes('CORS') || fetchError.message?.includes('Access-Control') || fetchError.name === 'TypeError') {
        if (import.meta.env.DEV) {
          console.error('❌ [Pain Point Miner] CORS/Network Error:', {
            url,
            error: fetchError.message,
            name: fetchError.name,
            stack: fetchError.stack,
          })
          console.error('💡 [Pain Point Miner] Troubleshooting steps:')
          console.error('   1. Hard refresh: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)')
          console.error('   2. Clear browser cache: DevTools → Network → Right-click → Clear cache')
          console.error('   3. Test in Incognito/Private mode')
          console.error('   4. Check if backend is running and CORS is configured')
        }
        throw new Error(`Network/CORS error: ${fetchError.message}. The backend may not be sending CORS headers. Try hard refresh (Ctrl+Shift+R) or test in Incognito mode.`)
    }
      throw fetchError
    }
    
    if (import.meta.env.DEV) {
      console.log('🔍 [Pain Point Miner] Response status:', response.status)
      console.log('🔍 [Pain Point Miner] Response headers:', {
        'access-control-allow-origin': response.headers.get('access-control-allow-origin'),
        'access-control-allow-methods': response.headers.get('access-control-allow-methods'),
      })
    }

    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
    if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
    }

      // For 403, check if it's a tier enforcement error before assuming API quota error
    if (response.status === 403) {
        try {
          const errorData: any = await response.json().catch(() => ({}))
          // Backend standardized format: { error_code, message }
          if (errorData?.error_code) {
            // Check if it's a tier enforcement error
            if (errorData.error_code === 'RAW_EXTRACTION_LIMIT_REACHED' ||
                errorData.error_code === 'AI_REPORT_LIMIT_REACHED' ||
                errorData.error_code === 'REPORT_TYPE_NOT_ALLOWED' ||
                errorData.error_code === 'FEATURE_LOCKED_BEFORE_AFTER') {
              throw new ApiResponseError(
                String(errorData.error_code),
                String(errorData.message || 'Feature not available on your plan'),
                403
              )
            }
            // Other 403 errors (like API quota) use the error code
            throw new ApiResponseError(
              String(errorData.error_code),
              String(errorData.message || 'Access denied'),
              403
            )
          }
          // Legacy format - assume API quota error
      throw new Error('YouTube API quota exceeded')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Access denied')
        }
    }

      // Use centralized error handler for all other errors
      await handleApiError(response, 'Pain Point Miner report generation')
    }

    const data = await response.json()
    
    if (import.meta.env.DEV) {
      console.log('🔍 [Pain Point Miner] Response data:', {
        has_report: !!data.report,
        report_length: data.report?.length || 0,
        stats: data.stats,
        pain_points_found: data.stats?.pain_points_found,
        comments_analyzed: data.stats?.comments_analyzed,
        csv_data_length: data.csv_data?.length || 0,
      })
    }
    
    return data
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) {
      throw err
    }
    throw new Error('An unexpected error occurred during report generation.')
  }
}


// YouTube Content DNA Mapper interfaces
export interface YouTubeChannelVideo {
  Video_Title: string
  Video_ID: string
  Published_Date: string
  Views: number
  Likes: number
  Comments: number
  Duration: string
  Is_Short: boolean
  Video_URL: string
}

export interface YouTubeContentDNADataResponse {
  channel_info: {
    channel_name: string
    channel_id: string
    subscribers: number
    total_views: number
    video_count: number
  }
  videos_data: YouTubeChannelVideo[]
  comments_data?: YouTubeComment[]
  stats: {
    videos_fetched: number
    shorts_included: boolean
    comments_fetched: number
  }
}

export interface YouTubeContentDNAPayload {
  token: string
  api_key: string
  channel_input: string
  video_sample_size: number
  include_shorts: boolean
  include_comments: boolean
  comments_per_video?: number
  comment_sort?: 'relevance' | 'time'
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
}

export interface YouTubeContentDNAResponse {
  report: string
  csv_data?: YouTubeChannelVideo[]
  comments_csv_data?: YouTubeComment[]
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE'
  base_credits?: number
  credits_used?: number
  stats: {
    videos_analyzed: number
    comments_analyzed: number
  }
}

export async function extractYouTubeContentDNAData(
  token: string,
  youtube_api_key: string,
  channel_input: string,
  video_sample_size: number,
  include_shorts: boolean,
  include_comments: boolean,
  comments_per_video?: number,
  comment_sort?: 'relevance' | 'time'
): Promise<YouTubeContentDNADataResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-content-dna-data`
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        api_key: youtube_api_key,
        channel_input,
        video_sample_size,
        include_shorts,
        include_comments,
        comments_per_video: include_comments ? (comments_per_video || 50) : undefined,
        comment_sort: include_comments ? (comment_sort || 'relevance') : undefined,
      }),
    })
    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
    if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      // For 403, check if it's a tier enforcement error before assuming API quota error
      if (response.status === 403) {
        try {
          const errorData: any = await response.json().catch(() => ({}))
          // Backend standardized format: { error_code, message }
          if (errorData?.error_code) {
            // Check if it's a tier enforcement error
            if (errorData.error_code === 'RAW_EXTRACTION_LIMIT_REACHED' ||
                errorData.error_code === 'AI_REPORT_LIMIT_REACHED' ||
                errorData.error_code === 'REPORT_TYPE_NOT_ALLOWED' ||
                errorData.error_code === 'FEATURE_LOCKED_BEFORE_AFTER') {
              throw new ApiResponseError(
                String(errorData.error_code),
                String(errorData.message || 'Feature not available on your plan'),
                403
              )
            }
            // Other 403 errors (like API quota) use the error code
            throw new ApiResponseError(
              String(errorData.error_code),
              String(errorData.message || 'Access denied'),
              403
            )
          }
          // Legacy format - assume API quota error
          throw new Error('YouTube API quota exceeded or not enabled')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Access denied')
        }
      }
      
      // Use centralized error handler for all other errors
      await handleApiError(response, 'Content DNA extraction')
    }
    const data = await response.json()
    
    // Debug: Log response structure
    if (import.meta.env.DEV) {
      console.log('🔍 [Content DNA API] Response structure:', {
        hasVideosData: !!data.videos_data,
        videosDataLength: data.videos_data?.length,
        hasCsvData: !!data.csv_data,
        csvDataLength: data.csv_data?.length,
        hasVideos: !!(data as any).videos,
        videosLength: (data as any).videos?.length,
        stats: data.stats,
        responseKeys: Object.keys(data)
      })
    }
    
    return data
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during extraction.')
  }
}

export async function generateYouTubeContentDNAReport(
  payload: YouTubeContentDNAPayload
): Promise<YouTubeContentDNAResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube-content-dna`
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: payload.token,
        api_key: payload.api_key,
        channel_input: payload.channel_input,
        video_sample_size: payload.video_sample_size,
        include_shorts: payload.include_shorts,
        include_comments: payload.include_comments,
        comments_per_video: payload.include_comments ? (payload.comments_per_video || 50) : undefined,
        comment_sort: payload.include_comments ? (payload.comment_sort || 'relevance') : undefined,
      }),
    })
    // Handle non-OK responses using centralized error handler
    if (!response.ok) {
      // Special handling for 400 (validation errors)
    if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            throw new ApiResponseError(
              String(error.error_code),
              String(error.message || error.error || 'Invalid request'),
              400
            )
          }
      throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      // For 403, check if it's a tier enforcement error before assuming API quota error
      if (response.status === 403) {
        try {
          const errorData: any = await response.json().catch(() => ({}))
          // Backend standardized format: { error_code, message }
          if (errorData?.error_code) {
            // Check if it's a tier enforcement error
            if (errorData.error_code === 'RAW_EXTRACTION_LIMIT_REACHED' ||
                errorData.error_code === 'AI_REPORT_LIMIT_REACHED' ||
                errorData.error_code === 'REPORT_TYPE_NOT_ALLOWED' ||
                errorData.error_code === 'FEATURE_LOCKED_BEFORE_AFTER') {
              throw new ApiResponseError(
                String(errorData.error_code),
                String(errorData.message || 'Feature not available on your plan'),
                403
              )
            }
            // Other 403 errors (like API quota) use the error code
            throw new ApiResponseError(
              String(errorData.error_code),
              String(errorData.message || 'Access denied'),
              403
            )
          }
          // Legacy format - assume API quota error
          throw new Error('YouTube API quota exceeded')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Access denied')
        }
      }
      
      // Use centralized error handler for all other errors
      await handleApiError(response, 'Content DNA report generation')
    }
    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during report generation.')
  }
}

// Google Maps Market Mapper
export interface GoogleMapsMarketDataPayload {
  token: string
  api_key: string
  query: string
  geography: string // Location name, Google Maps link, or "lat,lng" - backend resolves to center + bbox
  max_places: number
  coverage_mode: 'quick' | 'full'
  coverage_size?: 'small' | 'medium' | 'large' | 'city-wide' // Only for full scan mode
}

export interface GoogleMapsPlace {
  place_id: string
  name: string
  lat: number
  lng: number
  rating?: number | null
  user_ratings_total: number
  types?: string[]
  google_maps_url?: string
  address?: string
  archetype: 'LEADER' | 'CHALLENGER' | 'LONG_TAIL' | 'LOW_SIGNAL'
  v_bucket: 'P90+' | 'P70-90' | 'P30-70' | 'P0-30'
  r_bucket: 'HIGH' | 'MID' | 'LOW' | 'NA'
}

export interface GoogleMapsComputed {
  thresholds: {
    V_p90: number
    V_p70: number
    V_p30: number
    R_p70: number
  }
  heat: {
    supply: Array<{ lat: number; lng: number; weight: number }>
    attention: Array<{ lat: number; lng: number; weight: number }>
  }
  clusters?: Array<{
    cluster_id: string
    centroid: { lat: number; lng: number }
    place_count: number
    leaders: number
    sum_reviews: number
    avg_rating_weighted?: number
    top_places?: Array<{ name: string; reviews: number }>
  }>
  white_space?: Array<{
    zone_id: string
    bbox: {
      sw: { lat: number; lng: number }
      ne: { lat: number; lng: number }
    }
    score: number
    reason: string
    stats: {
      place_count: number
      neighbor_reviews_sum?: number
      leaders_nearby?: number
    }
  }>
}

export interface GoogleMapsMarketDataResponse {
  places: GoogleMapsPlace[]
  csv_data: any[]
  csv_data_cells?: any[]
  csv_data_clusters?: any[]
  total_places?: number
  after_brand_filter?: number
  avg_rating?: number
  api_calls_estimate?: number
  resolved_geography?: { // Geography resolved by backend (center + bbox)
    name?: string
    center?: { lat: number; lng: number }
    bbox?: any
  }
  stats?: {
    results_total: number
    results_after_brand_filter: number
    avg_rating: number
    avg_ratings_total: number
    api_calls_estimate: number
  }
  computed?: GoogleMapsComputed
  analytics?: {
    grid: {
      cells: Array<{
        centroid: { lat: number; lng: number }
        count: number
        avg_rating: number
        total_reviews: number
      }>
    }
    clusters: Array<{
      centroid: { lat: number; lng: number }
      places_count: number
      avg_rating: number
      total_reviews: number
    }>
    leaders: {
      trust_anchors: Array<{
        name: string
        rating: number
        reviews: number
        google_maps_url: string
        address: string
      }>
      high_quality_challengers: Array<{
        name: string
        rating: number
        reviews: number
        google_maps_url: string
        address: string
      }>
    }
    white_space: Array<{
      centroid: { lat: number; lng: number }
      description: string
    }>
    concentration?: {
      supply_share: number
      reviews_share: number
    }
    chain_share?: {
      outlets: number
    }
    top_brand_review_share?: number
  }
  message?: string
}

export interface GoogleMapsMarketReportPayload {
  token: string
  places: any[] // REQUIRED - array of places from extraction
  resolved_geography?: { // From extraction response
    name?: string
    center?: { lat: number; lng: number }
    bbox?: any
  }
  query: string
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Credit tier
  stats?: {
    results_total?: number
    results_after_brand_filter?: number
    avg_rating?: number
    avg_ratings_total?: number
    api_calls_estimate?: number
  }
  // Legacy fields (kept for backward compatibility, but places is required)
  api_key?: string
  geography?: string
  report_mode?: 'market_presence'
  max_places?: number
  coverage_mode?: 'quick' | 'full'
  coverage_size?: 'small' | 'medium' | 'large' | 'city-wide'
}

export interface GoogleMapsMarketReportResponse {
  report: string
  csv_data: any[]
  credits_remaining: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
  data_size_bucket?: 'SMALL' | 'LARGE'
  base_credits?: number
  credits_used?: number
  computed?: GoogleMapsComputed
  stats?: {
    unique_places?: number
    results_total?: number
  }
}

export async function extractGoogleMapsMarketData(
  payload: GoogleMapsMarketDataPayload
): Promise<GoogleMapsMarketDataResponse> {
  try {
    // Prepare payload - if api_key is not provided, backend should fetch from user profile
    const requestPayload: any = { ...payload }
    // Only send api_key if explicitly provided (not saved in profile)
    if (!requestPayload.api_key) {
      delete requestPayload.api_key
    }
    
    const response = await fetch(`${BASE_URL}/google-maps-market-mapper-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestPayload),
    })
    
    if (response.status === 401) throw new Error('Invalid token')
    if (response.status === 403) throw new Error('Google API quota/billing error')
    if (response.status === 400) throw new Error('Invalid request')
    if (!response.ok) throw new Error('Data extraction failed. Please try again.')
    
    const data = await response.json()
    
    // Check if response is wrapped in a 'data' key (some backends do this)
    if (data.data && !data.places) {
      return data.data
    }
    
    return data
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during data extraction.')
  }
}

export async function generateGoogleMapsMarketReport(
  payload: GoogleMapsMarketReportPayload
): Promise<GoogleMapsMarketReportResponse> {
  try {
    // Prepare payload - if api_key is not provided, backend should fetch from user profile
    const requestPayload: any = { ...payload }
    // Only send api_key if explicitly provided (not saved in profile)
    if (!requestPayload.api_key) {
      delete requestPayload.api_key
    }
    
    const response = await fetch(`${BASE_URL}/google-maps-market-mapper-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestPayload),
    })
    
    if (response.status === 400) {
      // Try to get error details from response
      let errorMessage = 'Invalid request'
      try {
        const errorData = await response.json()
        errorMessage = errorData.error || errorData.message || 'Invalid request'
      } catch {
        const errorText = await response.text()
        errorMessage = errorText || 'Invalid request'
      }
      throw new Error(errorMessage)
    }
    if (response.status === 401) throw new Error('Invalid token')
    if (response.status === 402) throw new Error('Insufficient credits')
    if (response.status === 413) {
      const error: any = await response.json()
      throw new Error(error.error || 'Dataset too large. Please narrow your selection or generate multiple reports.')
    }
    if (response.status === 403) throw new Error('Google API quota/billing error')
    if (!response.ok) throw new Error('Report generation failed. Please try again.')
    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during report generation.')
  }
}

// ============================================
// YouTube Format Miner (NEW - Simplified Tool)
// ============================================

export interface FormatMinerExtractPayload {
  token: string
  api_key: string
  mode: 'topic' | 'creator'
  topic?: string // Required when mode === 'topic'
  creator_url?: string // Required when mode === 'creator'
  // Topic mode fields
  timeframe?: number
  region?: string
  comment_volume?: number // Number of comments to fetch (topic mode)
  // Creator mode fields
  video_sample_size?: number
  include_shorts?: boolean
  include_comments?: boolean
  comments_per_video?: number
  comment_sort?: 'relevance' | 'time'
}

export interface FormatMinerExtractResponse {
  videos?: YouTubeVideo[]
  creators?: Array<{
    channel_id: string
    channel_name: string
    subscriber_count?: number
    video_count?: number
  }>
  // Comments (when include_comments is true in creator mode)
  comments?: YouTubeComment[]
  comments_data?: YouTubeComment[]
  comments_csv_data?: YouTubeComment[]
  stats: {
    videos_found: number
    creators_found?: number
    comments_fetched?: number
    mode: 'topic' | 'creator'
    topic?: string
    creator_name?: string
  }
}

export interface FormatMinerReportPayload {
  token: string
  api_key: string
  mode: 'topic' | 'creator'
  topic?: string
  creator_url?: string
  videos?: YouTubeVideo[]
  // Topic mode fields
  timeframe?: number
  region?: string
  // Creator mode fields
  video_sample_size?: number
  include_shorts?: boolean
  include_comments?: boolean
  comments_per_video?: number
  comment_sort?: 'relevance' | 'time'
}

export interface FormatMinerReportResponse {
  report: string // Markdown or HTML string
  csv_data?: YouTubeVideo[]
  comments_csv_data?: YouTubeComment[]
  credits_remaining: number
  credits_used?: number
  stats: {
    videos_analyzed: number
    comments_analyzed?: number
    mode: 'topic' | 'creator'
  }
}

// Extract Format Miner data (FREE)
export async function extractFormatMinerData(
  payload: FormatMinerExtractPayload
): Promise<FormatMinerExtractResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube/format-miner/extract`
  
  if (import.meta.env.DEV) {
    console.log('🔍 [Format Miner] Extracting data:', {
      mode: payload.mode,
      topic: payload.topic?.substring(0, 30),
      creator_url: payload.creator_url?.substring(0, 50),
    })
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      // Handle validation errors (400)
      if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            // Map backend error codes to user-friendly messages
            const errorCode = String(error.error_code)
            let userMessage = error.message || 'Invalid request'
            
            if (errorCode === 'MISSING_TOPIC') {
              userMessage = 'Enter a topic to continue.'
            } else if (errorCode === 'MISSING_CREATOR_URL') {
              userMessage = 'Paste a creator/channel link to continue.'
            } else if (errorCode === 'INVALID_MODE') {
              userMessage = 'Switch tabs and try again.'
            }
            
            throw new ApiResponseError(errorCode, userMessage, 400)
          }
          throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      await handleApiError(response, 'Format Miner extraction')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during extraction.')
  }
}

// Generate Format Miner report (PAID)
export async function generateFormatMinerReport(
  payload: FormatMinerReportPayload
): Promise<FormatMinerReportResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube/format-miner/report`
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      // Handle validation errors (400)
      if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            const errorCode = String(error.error_code)
            let userMessage = error.message || 'Invalid request'
            
            if (errorCode === 'MISSING_TOPIC') {
              userMessage = 'Enter a topic to continue.'
            } else if (errorCode === 'MISSING_CREATOR_URL') {
              userMessage = 'Paste a creator/channel link to continue.'
            } else if (errorCode === 'INVALID_MODE') {
              userMessage = 'Switch tabs and try again.'
            }
            
            throw new ApiResponseError(errorCode, userMessage, 400)
          }
          throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      await handleApiError(response, 'Format Miner report generation')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during report generation.')
  }
}

// ============================================
// YouTube Audience Signal Miner (NEW - Simplified Tool)
// ============================================

export interface AudienceSignalMinerExtractPayload {
  token: string
  api_key: string
  mode: 'topic' | 'video'
  topic?: string // Required when mode === 'topic'
  video_url?: string // Required when mode === 'video'
  // Topic mode fields
  timeframe?: number
  region?: string
  comment_volume?: number
  // Video mode fields (comment_volume also used here)
}

export interface AudienceSignalMinerExtractResponse {
  videos?: YouTubeVideo[]
  comments?: YouTubeComment[]
  stats: {
    videos_scanned?: number
    comment_count: number
    mode: 'topic' | 'video'
    topic?: string
    video_title?: string
  }
}

export interface AudienceSignalMinerReportPayload {
  token: string
  api_key: string
  mode: 'topic' | 'video'
  topic?: string
  video_url?: string
  videos?: YouTubeVideo[]
  comments?: YouTubeComment[]
  // Topic mode fields
  timeframe?: number
  region?: string
  comment_volume?: number
  // Video mode fields (comment_volume also used here)
}

export interface AudienceSignalMinerReportResponse {
  report: string // Markdown or HTML string
  csv_data?: YouTubeComment[]
  credits_remaining: number
  credits_used?: number
  stats: {
    comments_analyzed: number
    pain_points_found?: number
    mode: 'topic' | 'video'
  }
}

// Extract Audience Signal Miner data (FREE)
export async function extractAudienceSignalMinerData(
  payload: AudienceSignalMinerExtractPayload
): Promise<AudienceSignalMinerExtractResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube/audience-signal-miner/extract`
  
  if (import.meta.env.DEV) {
    console.log('🔍 [Audience Signal Miner] Extracting data:', {
      mode: payload.mode,
      topic: payload.topic?.substring(0, 30),
      video_url: payload.video_url?.substring(0, 50),
    })
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      // Handle validation errors (400)
      if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            const errorCode = String(error.error_code)
            let userMessage = error.message || 'Invalid request'
            
            if (errorCode === 'MISSING_TOPIC') {
              userMessage = 'Enter a topic to continue.'
            } else if (errorCode === 'MISSING_VIDEO_URL') {
              userMessage = 'Paste a YouTube video link to continue.'
            } else if (errorCode === 'INVALID_MODE') {
              userMessage = 'Switch tabs and try again.'
            }
            
            throw new ApiResponseError(errorCode, userMessage, 400)
          }
          throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      await handleApiError(response, 'Audience Signal Miner extraction')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during extraction.')
  }
}

// Generate Audience Signal Miner report (PAID)
export async function generateAudienceSignalMinerReport(
  payload: AudienceSignalMinerReportPayload
): Promise<AudienceSignalMinerReportResponse> {
  const url = `${BASE_URL.replace(/\/$/, '')}/youtube/audience-signal-miner/report`
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      // Handle validation errors (400)
      if (response.status === 400) {
        try {
          const error: any = await response.json().catch(() => ({}))
          if (error?.error_code) {
            const errorCode = String(error.error_code)
            let userMessage = error.message || 'Invalid request'
            
            if (errorCode === 'MISSING_TOPIC') {
              userMessage = 'Enter a topic to continue.'
            } else if (errorCode === 'MISSING_VIDEO_URL') {
              userMessage = 'Paste a YouTube video link to continue.'
            } else if (errorCode === 'INVALID_MODE') {
              userMessage = 'Switch tabs and try again.'
            }
            
            throw new ApiResponseError(errorCode, userMessage, 400)
          }
          throw new Error(error.error || 'Invalid request')
        } catch (err) {
          if (err instanceof ApiResponseError || err instanceof Error) throw err
          throw new Error('Invalid request')
        }
      }
      
      await handleApiError(response, 'Audience Signal Miner report generation')
    }

    return response.json()
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Network error: ${err.message}. Please check your connection.`)
    }
    if (err instanceof Error) throw err
    throw new Error('An unexpected error occurred during report generation.')
  }
}

// Scheduler API Types and Functions
export interface CreateSchedulerJobRequest {
  app_url?: string // Required for bug_hunter/health_check
  topic?: string // Required for format_miner_topic
  weekday: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
  time_hhmm: string // Format: "HH:MM"
  timezone: string // e.g., "Asia/Kolkata"
  recipients: string[] // Array of email addresses
  locale?: string // Optional locale code
  schedule_type?: 'csv' | 'report' // Default: "report"
  job_type?: 'bug_hunter' | 'health_check' | 'format_miner_topic' // Default: "bug_hunter"
  max_reviews?: number // Default: 500 (for bug_hunter)
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP' // Stored but ignored for CSV
}

export interface SchedulerJob {
  id: string
  app_url?: string // For bug_hunter/health_check
  topic?: string // For format_miner_topic
  app_name?: string
  weekday: string
  time_hhmm: string
  timezone: string
  recipients: string[]
  locale?: string
  status: 'active' | 'paused'
  next_run_at?: string
  last_run_at?: string
  last_run_status?: 'success' | 'failed'
  last_run_error?: string
  created_at: string
  updated_at: string
  schedule_type?: 'csv' | 'report' // Default: "report"
  job_type?: 'bug_hunter' | 'health_check' | 'format_miner_topic' // Default: "bug_hunter"
  max_reviews?: number
  report_type?: 'QUICK' | 'STANDARD' | 'DEEP'
}

export interface SchedulerJobRun {
  id: string
  job_id: string
  status: 'success' | 'failed'
  started_at: string
  completed_at?: string
  error_message?: string
  report_url?: string
}

export interface CreateSchedulerJobResponse {
  job: SchedulerJob
}

export interface UpdateSchedulerJobResponse {
  job: SchedulerJob
}

export interface ListSchedulerJobsResponse {
  jobs: SchedulerJob[]
}

export interface ListSchedulerJobRunsResponse {
  runs: SchedulerJobRun[]
}

function normalizeSchedulerRecipients(input: any): string[] {
  if (!input) return []
  if (Array.isArray(input)) return input.filter((x) => typeof x === 'string' && x.trim()).map((s) => s.trim())
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return []
    // JSON array string?
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          return parsed.filter((x) => typeof x === 'string' && x.trim()).map((s) => s.trim())
        }
      } catch {
        // fall through
      }
    }
    // Comma-separated emails?
    if (trimmed.includes(',')) {
      return trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    }
    // Single email
    return [trimmed]
  }
  if (typeof input === 'object') {
    // Common shapes: { emails: [...] } / { recipients: [...] } / {0: 'a', 1: 'b'}
    const nested = (input as any).emails ?? (input as any).recipients ?? (input as any).recipient_emails
    if (Array.isArray(nested)) {
      return nested.filter((x: any) => typeof x === 'string' && x.trim()).map((s: string) => s.trim())
    }
    const values = Object.values(input)
    return values.filter((x) => typeof x === 'string' && x.trim()).map((s) => (s as string).trim())
  }
  return []
}

function inferWeekdayFromNextRunAt(nextRunAt?: string): string | null {
  if (!nextRunAt) return null
  const d = new Date(nextRunAt)
  if (Number.isNaN(d.getTime())) return null
  try {
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(d)
    return weekday.toLowerCase()
  } catch {
    return null
  }
}

function normalizeSchedulerWeekday(rawWeekday: any, nextRunAt?: string): string {
  const valid = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
  const inferred = inferWeekdayFromNextRunAt(nextRunAt)

  // Already a weekday string
  if (typeof rawWeekday === 'string') {
    const w = rawWeekday.trim().toLowerCase()
    if (valid.has(w)) return w
    // Sometimes backend might return 'Wednesday'
    if (valid.has(w.toLowerCase())) return w.toLowerCase()
    // Numeric string
    const n = parseInt(w, 10)
    if (Number.isFinite(n)) rawWeekday = n
  }

  // Numeric weekday index (ambiguous). We'll disambiguate using next_run_at if present.
  const n = typeof rawWeekday === 'number' ? rawWeekday : NaN
  if (!Number.isFinite(n)) return inferred && valid.has(inferred) ? inferred : 'monday'

  const oneIndexed: Record<number, string> = { 1: 'monday', 2: 'tuesday', 3: 'wednesday', 4: 'thursday', 5: 'friday', 6: 'saturday', 7: 'sunday' }
  const zeroIndexedMonday: Record<number, string> = { 0: 'monday', 1: 'tuesday', 2: 'wednesday', 3: 'thursday', 4: 'friday', 5: 'saturday', 6: 'sunday' }
  const zeroIndexedSunday: Record<number, string> = { 0: 'sunday', 1: 'monday', 2: 'tuesday', 3: 'wednesday', 4: 'thursday', 5: 'friday', 6: 'saturday' }

  const candidates = [oneIndexed[n], zeroIndexedMonday[n], zeroIndexedSunday[n]].filter(Boolean) as string[]
  if (inferred && valid.has(inferred)) {
    const match = candidates.find((c) => c === inferred)
    if (match) return match
  }

  // Default: backend has been observed returning 2 for Wednesday => 0-indexed Monday mapping
  return zeroIndexedMonday[n] || oneIndexed[n] || (inferred && valid.has(inferred) ? inferred : 'monday')
}

function normalizeSchedulerJob(raw: any): SchedulerJob {
  const nextRunAt = raw?.next_run_at ?? raw?.nextRunAt
  const recipientsRaw =
    raw?.recipients ??
    raw?.recipient_emails ??
    raw?.recipients_emails ??
    raw?.emails ??
    raw?.email_recipients ??
    raw?.recipient_list ??
    raw?.email_list

  return {
    id: String(raw?.id ?? ''),
    app_url: raw?.app_url ?? raw?.appUrl ?? undefined,
    topic: raw?.topic ?? undefined,
    app_name: raw?.app_name ?? raw?.appName ?? undefined,
    weekday: normalizeSchedulerWeekday(raw?.weekday ?? raw?.day_of_week ?? raw?.weekday_index, nextRunAt),
    time_hhmm: String(raw?.time_hhmm ?? raw?.time ?? '09:00').slice(0, 5),
    timezone: String(raw?.timezone ?? 'Asia/Kolkata'),
    recipients: normalizeSchedulerRecipients(recipientsRaw),
    locale: raw?.locale ?? undefined,
    status: (raw?.status === 'paused' ? 'paused' : 'active'),
    next_run_at: nextRunAt ?? undefined,
    last_run_at: raw?.last_run_at ?? raw?.lastRunAt ?? undefined,
    last_run_status: raw?.last_run_status ?? raw?.lastRunStatus ?? undefined,
    last_run_error: raw?.last_run_error ?? raw?.lastRunError ?? undefined,
    created_at: String(raw?.created_at ?? raw?.createdAt ?? ''),
    updated_at: String(raw?.updated_at ?? raw?.updatedAt ?? ''),
    schedule_type: raw?.schedule_type ?? raw?.scheduleType ?? undefined,
    job_type: raw?.job_type ?? raw?.jobType ?? undefined,
    max_reviews: raw?.max_reviews ?? raw?.maxReviews ?? undefined,
    report_type: raw?.report_type ?? raw?.reportType ?? undefined,
  }
}

// Create a new scheduler job
export async function createSchedulerJob(
  token: string,
  payload: CreateSchedulerJobRequest
): Promise<CreateSchedulerJobResponse> {
  const response = await fetch(`${BASE_URL}/scheduler/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    await handleApiError(response, 'Create scheduler job')
  }

  return response.json()
}

// Get all scheduler jobs for the user
export async function listSchedulerJobs(token: string): Promise<ListSchedulerJobsResponse> {
  try {
    const response = await fetch(`${BASE_URL}/scheduler/jobs`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })

    if (!response.ok) {
      // Log error details for debugging
      if (response.status === 500) {
        const errorText = await response.text()
        if (import.meta.env.DEV) {
          console.error('Scheduler jobs endpoint returned 500:', errorText)
        }
        throw new Error('Scheduler service is temporarily unavailable. Please try again later.')
      }
      await handleApiError(response, 'List scheduler jobs')
    }

    const data: any = await response.json().catch(() => ({}))
    const rawJobs = Array.isArray(data?.jobs) ? data.jobs : []
    return { jobs: rawJobs.map(normalizeSchedulerJob) }
  } catch (err) {
    if (err instanceof Error) {
      throw err
    }
    throw new Error('Failed to load scheduler jobs')
  }
}

// Get a specific scheduler job
export async function getSchedulerJob(token: string, jobId: string): Promise<{ job: SchedulerJob }> {
  const response = await fetch(`${BASE_URL}/scheduler/jobs/${jobId}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  })

  if (!response.ok) {
    await handleApiError(response, 'Get scheduler job')
  }

  return response.json()
}

// Update a scheduler job
export async function updateSchedulerJob(
  token: string,
  jobId: string,
  payload: Partial<CreateSchedulerJobRequest> & { status?: 'active' | 'paused' }
): Promise<UpdateSchedulerJobResponse> {
  const response = await fetch(`${BASE_URL}/scheduler/jobs/${jobId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    await handleApiError(response, 'Update scheduler job')
  }

  return response.json()
}

// Delete a scheduler job
export async function deleteSchedulerJob(token: string, jobId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/scheduler/jobs/${jobId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  })

  if (!response.ok) {
    await handleApiError(response, 'Delete scheduler job')
  }
}

// Get runs for a specific scheduler job
export async function listSchedulerJobRuns(
  token: string,
  jobId: string,
  limit: number = 10
): Promise<ListSchedulerJobRunsResponse> {
  const response = await fetch(`${BASE_URL}/scheduler/jobs/${jobId}/runs?limit=${limit}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  })

  if (!response.ok) {
    await handleApiError(response, 'List scheduler job runs')
  }

  return response.json()
}
