import { useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayWithExpiry } from '@/lib/tiers'

const CREDITS_TOOLTIP_SEEN_KEY = 'blitzresearch_credits_tooltip_seen'

function CreditsWithTooltip({
  label,
  showFirstTimeTooltip,
}: {
  label: string
  showFirstTimeTooltip: boolean
}) {
  const [show, setShow] = useState(false)
  const [hasSeen, setHasSeen] = useState(false)

  const shouldShowTooltip = show && showFirstTimeTooltip && !hasSeen

  const handleOpen = () => {
    setShow(true)
    if (showFirstTimeTooltip) {
      setHasSeen(true)
      localStorage.setItem(CREDITS_TOOLTIP_SEEN_KEY, 'true')
    }
  }

  return (
    <div className="relative inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-gray-50 border border-gray-200 text-sm font-medium text-gray-900">
      <span>Credits remaining: {label}</span>
      <button
        type="button"
        onMouseEnter={handleOpen}
        onMouseLeave={() => setShow(false)}
        onFocus={handleOpen}
        onBlur={() => setShow(false)}
        className="text-muted-foreground hover:text-foreground rounded p-0.5"
        aria-label="Credits help"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {shouldShowTooltip && (
        <span
          className="absolute right-0 top-full z-10 mt-1 w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          role="tooltip"
        >
          1 credit ≈ 1 unit of data; full reports use more. Buy more in Settings.
        </span>
      )}
    </div>
  )
}

export function TopBar() {
  const { userPlan, credits } = useAuth()
  const creditsLabel = userPlan?.tier === 'FREE' ? '1 AI report' : credits.toLocaleString()
  const showFirstTimeTooltip = localStorage.getItem(CREDITS_TOOLTIP_SEEN_KEY) !== 'true'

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
            <CreditsWithTooltip label={creditsLabel} showFirstTimeTooltip={showFirstTimeTooltip} />
          </>
        )}
      </div>
    </header>
  )
}



