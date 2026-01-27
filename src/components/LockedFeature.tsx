import { Lock, ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getTierDisplayName } from '@/lib/tiers'
import type { UserTier } from '@/lib/tiers'

interface LockedFeatureProps {
  featureName: string
  requiredTier: UserTier
  currentTier?: UserTier | null
  upgradeUrl?: string
  onUpgrade?: () => void
  className?: string
}

export function LockedFeature({
  featureName,
  requiredTier,
  currentTier,
  upgradeUrl = 'https://blitzresearch.netlify.app/landingpage.html#pricing',
  onUpgrade,
  className = ''
}: LockedFeatureProps) {
  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade()
    } else {
      window.open(upgradeUrl, '_blank')
    }
  }

  return (
    <div className={`bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg p-8 text-center ${className}`}>
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-gray-200 flex items-center justify-center">
          <Lock className="w-8 h-8 text-gray-500" />
        </div>
        <div className="space-y-2">
          <h3 className="text-xl font-semibold text-gray-900">{featureName}</h3>
          <p className="text-sm text-gray-600">
            This feature is available on <span className="font-semibold">{getTierDisplayName(requiredTier)}</span> plan.
            {currentTier && (
              <> You're currently on <span className="font-semibold">{getTierDisplayName(currentTier)}</span>.</>
            )}
          </p>
        </div>
        <Button
          onClick={handleUpgrade}
          className="bg-blue-600 hover:bg-blue-700 text-white"
        >
          Upgrade to {getTierDisplayName(requiredTier)}
          <ArrowUpRight className="w-4 h-4 ml-2" />
        </Button>
      </div>
    </div>
  )
}

interface LockBadgeProps {
  requiredTier: UserTier
  className?: string
}

export function LockBadge({ requiredTier, className = '' }: LockBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-800 ${className}`}>
      <Lock className="w-3 h-3" />
      {getTierDisplayName(requiredTier)}+
    </span>
  )
}

interface ProBadgeProps {
  className?: string
}

export function ProBadge({ className = '' }: ProBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-800 ${className}`}>
      Pro
    </span>
  )
}
