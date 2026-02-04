/**
 * Tier and entitlement management utilities
 */

export type UserTier = 'FREE' | 'STARTER' | 'PRO'

export interface Entitlements {
  features: {
    before_after_analysis?: boolean
    [key: string]: boolean | undefined
  }
  allowed_report_types: ReportType[]
  limits: {
    raw_extractions?: number
    quick_reports?: number
    [key: string]: number | undefined
  }
  usage: {
    raw_extractions?: number
    quick_reports?: number
    [key: string]: number | undefined
  }
}

export type ReportType = 'QUICK' | 'STANDARD' | 'DEEP'

export interface UserPlan {
  tier: UserTier // Effective tier (FREE if expired)
  credits_balance: number
  email?: string // User's primary email
  entitlements: Entitlements
  expiry_date?: string | null // tier_expires_at from backend
  tier_expired?: boolean // true if tier has expired
  stored_tier?: UserTier // Original tier from DB (before expiry check)
}

/**
 * Get display name for tier
 */
export function getTierDisplayName(tier: UserTier): string {
  const names: Record<UserTier, string> = {
    FREE: 'Free',
    STARTER: 'Starter',
    PRO: 'Pro'
  }
  return names[tier] || tier
}

/**
 * Get tier display with expiry status
 * Returns display name with "(expired)" suffix if tier has expired
 */
export function getTierDisplayWithExpiry(plan: UserPlan | null): string {
  if (!plan) return 'Free'
  const displayName = getTierDisplayName(plan.tier)
  if (plan.tier_expired && plan.stored_tier && plan.stored_tier !== 'FREE') {
    return `${displayName} (expired)`
  }
  return displayName
}

/**
 * Check if user has access to a feature
 */
export function hasFeatureAccess(entitlements: Entitlements | null, feature: string): boolean {
  if (!entitlements) return false
  return entitlements.features[feature] === true
}

/**
 * Check if user can use a report type
 */
export function canUseReportType(entitlements: Entitlements | null, reportType: ReportType): boolean {
  if (!entitlements) return false
  return entitlements.allowed_report_types.includes(reportType)
}

/**
 * Get available report types for a tier
 * STARTER and PRO both have access to all report types (QUICK, STANDARD, DEEP)
 */
export function getAvailableReportTypes(tier: UserTier): ReportType[] {
  switch (tier) {
    case 'FREE':
      return ['QUICK']
    case 'STARTER':
      return ['QUICK', 'STANDARD', 'DEEP']
    case 'PRO':
      return ['QUICK', 'STANDARD', 'DEEP']
    default:
      return ['QUICK']
  }
}

/**
 * Check if user has reached a limit
 */
export function hasReachedLimit(entitlements: Entitlements | null, limitKey: string): boolean {
  if (!entitlements) return false
  const limit = entitlements.limits[limitKey]
  const usage = entitlements.usage[limitKey] || 0
  if (limit === undefined) return false
  return usage >= limit
}

/**
 * Get remaining count for a limit
 */
export function getRemainingCount(entitlements: Entitlements | null, limitKey: string): number | null {
  if (!entitlements) return null
  const limit = entitlements.limits[limitKey]
  const usage = entitlements.usage[limitKey] || 0
  if (limit === undefined) return null
  return Math.max(0, limit - usage)
}

/**
 * Check if Before-After is available (Pro+ only)
 * For Pro tier, assume feature is available even if feature flag isn't explicitly set
 * (fallback for backend that may not return the feature flag)
 */
export function isBeforeAfterAvailable(plan: UserPlan | null): boolean {
  if (!plan) return false
  // Pro tier always has access to Before-After
  if (plan.tier === 'PRO') {
    // Check if feature flag is explicitly set
    const featureFlag = plan.entitlements?.features?.before_after_analysis
    // If explicitly true, return true
    // If undefined (not set by backend), default to true for Pro tier
    // Only return false if explicitly set to false
    return featureFlag !== false
  }
  return false
}

/**
 * Check if FREE tier extraction limit is reached
 */
export function isFreeExtractionLimitReached(plan: UserPlan | null): boolean {
  if (!plan || plan.tier !== 'FREE') return false
  return hasReachedLimit(plan.entitlements, 'raw_extractions')
}

/**
 * Check if FREE tier AI report limit is reached
 */
export function isFreeReportLimitReached(plan: UserPlan | null): boolean {
  if (!plan || plan.tier !== 'FREE') return false
  return hasReachedLimit(plan.entitlements, 'ai_quick_reports')
}

/**
 * Get FREE tier extraction usage display
 */
export function getFreeExtractionUsage(plan: UserPlan | null): string | null {
  if (!plan || plan.tier !== 'FREE') return null
  const usage = plan.entitlements.usage.raw_extractions || 0
  const limit = plan.entitlements.limits.raw_extractions || 0
  return `${usage}/${limit} used`
}

/**
 * Get FREE tier AI report usage display
 */
export function getFreeReportUsage(plan: UserPlan | null): string | null {
  if (!plan || plan.tier !== 'FREE') return null
  const usage = plan.entitlements.usage.ai_quick_reports || 0
  const limit = plan.entitlements.limits.ai_quick_reports || 0
  return `${usage}/${limit} used`
}

/**
 * Check if user is on PRO tier
 */
export function isProTier(plan: UserPlan | null): boolean {
  return plan?.tier === 'PRO'
}

