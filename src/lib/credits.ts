/**
 * Credit Usage System
 * Maps report types to credit tiers and provides UI helpers
 */

export type ReportType = 'QUICK' | 'STANDARD' | 'DEEP'

export interface CreditInfo {
  type: ReportType
  credits: number
  label: string
  color: string
}

export const CREDIT_TIERS: Record<ReportType, CreditInfo> = {
  QUICK: {
    type: 'QUICK',
    credits: 10,
    label: 'Quick AI Report',
    color: 'green',
  },
  STANDARD: {
    type: 'STANDARD',
    credits: 15,
    label: 'Standard AI Report',
    color: 'blue',
  },
  DEEP: {
    type: 'DEEP',
    credits: 20,
    label: 'Deep AI Report',
    color: 'purple',
  },
}

/**
 * Get credit info for a report type
 */
export function getCreditInfo(type: ReportType): CreditInfo {
  return CREDIT_TIERS[type]
}

/**
 * Get formatted label for UI display
 */
export function getCreditLabel(type: ReportType): string {
  const info = CREDIT_TIERS[type]
  return `${info.label} · ${info.credits} credits`
}

/**
 * Check if user has enough credits
 * For large datasets, check against base + 10
 */
export function hasEnoughCredits(userCredits: number, reportType: ReportType, isLargeDataset: boolean = false): boolean {
  const base = CREDIT_TIERS[reportType].credits
  const needed = isLargeDataset ? base + 10 : base
  return userCredits >= needed
}

/**
 * Get low credit warning message
 */
export function getLowCreditWarning(credits: number, reportType: ReportType): string | null {
  const needed = CREDIT_TIERS[reportType].credits
  
  if (credits === 0) {
    return "You've used your credits. Top up to generate new AI reports."
  }
  
  if (credits < needed) {
    return "Not enough credits for this report"
  }
  
  if (credits <= 20) {
    return "You're running low on credits. Most teams top up at this stage."
  }
  
  return null
}

/**
 * Check if credits are low (≤ 20)
 */
export function isLowCredits(credits: number): boolean {
  return credits <= 20 && credits > 0
}

/**
 * Check if credits are zero
 */
export function isZeroCredits(credits: number): boolean {
  return credits === 0
}

/**
 * Data size thresholds
 */
const DATA_THRESHOLDS = {
  comments: { small: 1000, hard: 2000 },
  reviews: { small: 1000, hard: 2000 },
  places: { small: 500, hard: 2000 },
}

export type DataType = 'comments' | 'reviews' | 'places'
export type DataSizeBucket = 'SMALL' | 'LARGE' | 'EXCEEDED'

/**
 * Estimate credits based on data count and type
 * Returns bucket and estimated credits
 */
export function estimateCredits(
  dataCount: number,
  dataType: DataType,
  reportType: ReportType
): { bucket: DataSizeBucket; credits: number | null } {
  const base = CREDIT_TIERS[reportType].credits
  const limit = DATA_THRESHOLDS[dataType]
  
  // EXCEEDED: > hard limit (e.g., > 2000)
  if (dataCount > limit.hard) {
    return { bucket: 'EXCEEDED', credits: null }
  }
  // LARGE: > small limit and <= hard limit (e.g., > 1000 and <= 2000)
  // Note: Backend might treat exactly 2000 as SMALL, so we use >= for LARGE check
  if (dataCount > limit.small && dataCount <= limit.hard) {
    return { bucket: 'LARGE', credits: base + 10 }
  }
  // SMALL: <= small limit (e.g., <= 1000)
  // Also falls here if exactly at hard limit and backend treats it as SMALL
  return { bucket: 'SMALL', credits: base }
}

/**
 * Get credit range for endpoints without FREE extraction
 */
export function getCreditRange(reportType: ReportType): string {
  const base = CREDIT_TIERS[reportType].credits
  const max = base + 10
  return `${base}-${max} credits`
}

/**
 * Get "starting from" display for endpoints without FREE extraction
 */
export function getStartingFromCredits(reportType: ReportType): string {
  const base = CREDIT_TIERS[reportType].credits
  return `Starting from ${base} credits`
}

/**
 * Format credits used display with bucket breakdown
 */
export function formatCreditsUsed(
  baseCredits?: number,
  dataSizeBucket?: DataSizeBucket,
  creditsUsed?: number,
  reportType?: ReportType
): string {
  if (baseCredits && dataSizeBucket && creditsUsed) {
    if (dataSizeBucket === 'SMALL') {
      return `${creditsUsed} credits`
    }
    if (dataSizeBucket === 'LARGE') {
      return `${baseCredits} base + 10 (large dataset) = ${creditsUsed} credits`
    }
    return `${creditsUsed} credits`
  }
  if (creditsUsed) {
    return `${creditsUsed} credits`
  }
  if (reportType) {
    return getCreditRange(reportType)
  }
  return 'Credits vary by volume'
}

/**
 * Get exact credit estimate for display
 */
export function getExactCreditEstimate(reportType: ReportType, bucket: DataSizeBucket): number | null {
  const base = CREDIT_TIERS[reportType].credits
  if (bucket === 'EXCEEDED') return null
  if (bucket === 'LARGE') return base + 10
  return base
}

