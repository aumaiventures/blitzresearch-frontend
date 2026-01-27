import { useAuth } from '@/contexts/AuthContext'
import { hasReachedLimit, getRemainingCount } from '@/lib/tiers'

interface UsageIndicatorProps {
  limitKey: string
  label: string
  className?: string
}

export function UsageIndicator({ limitKey, label, className = '' }: UsageIndicatorProps) {
  const { userPlan } = useAuth()
  
  // Only show usage indicators for FREE tier users
  if (!userPlan || userPlan.tier !== 'FREE') {
    return null
  }

  const limit = userPlan.entitlements.limits[limitKey]
  const usage = userPlan.entitlements.usage[limitKey] || 0
  const remaining = getRemainingCount(userPlan.entitlements, limitKey)
  const reached = hasReachedLimit(userPlan.entitlements, limitKey)

  if (limit === undefined) {
    return null
  }

  return (
    <div className={`text-xs ${reached ? 'text-red-600' : 'text-gray-600'} ${className}`}>
      <span className="font-medium">{label}:</span>{' '}
      <span>{usage} / {limit} used</span>
      {remaining !== null && remaining > 0 && (
        <span className="text-gray-500"> ({remaining} remaining)</span>
      )}
      {reached && (
        <span className="block mt-1 text-red-600 font-medium">
          You've reached your limit. Upgrade to continue.
        </span>
      )}
    </div>
  )
}

