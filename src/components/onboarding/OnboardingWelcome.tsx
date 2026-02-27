import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayName } from '@/lib/tiers'
import type { UserPlan } from '@/lib/tiers'
import { HelpCircle } from 'lucide-react'

const ONBOARDING_SEEN_KEY = 'blitzresearch_onboarding_seen'

function formatExpiry(expiry: string | null | undefined): string {
  if (!expiry) return '—'
  try {
    const d = new Date(expiry)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return '—'
  }
}

function CreditsTooltip({ tier }: { tier: string }) {
  const [show, setShow] = useState(false)
  const isFree = tier === 'FREE'
  const text = isFree
    ? 'Credits are used per extraction. Free tier includes limited extractions; upgrade for more.'
    : 'Credits are used per extraction. Buy more in Settings when you need them.'
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        className="text-muted-foreground hover:text-foreground ml-1 rounded p-0.5"
        aria-label="Credits help"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {show && (
        <span
          className="absolute left-0 top-full z-10 mt-1 w-64 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          role="tooltip"
        >
          {text}
        </span>
      )}
    </span>
  )
}

interface OnboardingWelcomeProps {
  onStart: () => void
  onSkip: () => void
  onDontShowAgain: () => void
}

export function OnboardingWelcome({ onStart, onSkip, onDontShowAgain }: OnboardingWelcomeProps) {
  const { userPlan, credits } = useAuth()
  const plan = userPlan
  const tier = plan?.tier ?? 'FREE'
  const tierLabel = getTierDisplayName(tier)
  const creditsDisplay = plan?.credits_balance ?? credits
  const expiry = plan?.expiry_date

  // Tier-based sub-line (plan)
  const subLineFree =
    'You have 1 full AI report to use — we\'ll show you when to use it.'
  const subLineStarter =
    'You have 100 credits for extractions and full AI reports.'
  const subLinePro =
    'Scheduling and full access to all tools are enabled.'
  const subLine =
    tier === 'FREE'
      ? subLineFree
      : tier === 'STARTER'
        ? subLineStarter
        : subLinePro

  const handleDontShowAgain = () => {
    localStorage.setItem(ONBOARDING_SEEN_KEY, 'true')
    onDontShowAgain()
  }

  return (
    <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center shadow-sm">
      <h1 className="text-2xl font-bold text-foreground">Welcome to BlitzResearch</h1>

      <div className="mt-6 space-y-2 text-left rounded-lg bg-muted/50 p-4">
        <p className="text-sm font-medium text-foreground">
          Plan: {tierLabel}
          <CreditsTooltip tier={tier} />
        </p>
        <p className="text-sm text-muted-foreground">
          Credits available: {creditsDisplay.toLocaleString()}
        </p>
        {expiry && tier !== 'FREE' && (
          <p className="text-sm text-muted-foreground">
            Credits expiry: {formatExpiry(expiry)}
          </p>
        )}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">{subLine}</p>

      <p className="mt-6 text-muted-foreground">
        BlitzResearch extracts structured insights from reviews, comments and apps in seconds.
      </p>

      <div className="mt-8 flex flex-col gap-3">
        <Button onClick={onStart} className="w-full" size="lg">
          Start your first extraction
        </Button>
        <Button onClick={onSkip} variant="ghost" className="w-full" size="lg">
          Skip
        </Button>
      </div>

      <p className="mt-6">
        <button
          type="button"
          onClick={handleDontShowAgain}
          className="text-xs text-muted-foreground underline hover:text-foreground"
        >
          Don&apos;t show onboarding again
        </button>
      </p>
    </div>
  )
}

export function getOnboardingSeen(): boolean {
  return localStorage.getItem(ONBOARDING_SEEN_KEY) === 'true'
}

export function setOnboardingSeen(seen: boolean): void {
  if (seen) {
    localStorage.setItem(ONBOARDING_SEEN_KEY, 'true')
  } else {
    localStorage.removeItem(ONBOARDING_SEEN_KEY)
  }
}
