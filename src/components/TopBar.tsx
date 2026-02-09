import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayWithExpiry } from '@/lib/tiers'

export function TopBar() {
  const { userPlan, credits } = useAuth()
  
  // Don't show credits for FREE tier users
  const showCredits = userPlan && userPlan.tier !== 'FREE'
  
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
            {showCredits && (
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



