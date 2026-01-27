import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayWithExpiry } from '@/lib/tiers'

export function TopBar() {
  const { userPlan, credits } = useAuth()
  
  // Only show credits for STARTER and PRO users, never for FREE
  // Be very explicit: check userPlan exists, tier exists, and tier is not FREE
  const shouldShowCredits = userPlan?.tier && userPlan.tier !== 'FREE'
  
  return (
    <header className="h-16 border-b border-border bg-background flex items-center px-6 shrink-0">
      <div className="flex items-center justify-end gap-3 w-full">
        {userPlan && (
          <>
            <div className={`px-3 py-1.5 rounded-md border text-sm font-medium ${
              userPlan.tier_expired 
                ? 'bg-amber-50 border-amber-200 text-amber-900' 
                : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}>
              Plan: {getTierDisplayWithExpiry(userPlan)}
            </div>
            {/* Only show credits for STARTER and PRO users, never for FREE */}
            {shouldShowCredits && (
              <div className="px-3 py-1.5 rounded-md bg-gray-50 border border-gray-200 text-sm font-medium text-gray-900">
                Credits: {credits.toLocaleString()}
              </div>
            )}
          </>
        )}
      </div>
    </header>
  )
}



