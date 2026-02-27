import { useState } from 'react'
import { Smartphone, MessageSquare, Youtube } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'

interface CardConfig {
  id: string
  title: string
  tooltip: string
  icon: React.ReactNode
  mainNav: string
  nestedNav: string
}

const CARDS: CardConfig[] = [
  {
    id: 'playstore',
    title: 'Analyze Play Store App',
    tooltip: 'Get bugs, feature requests, and sentiment from app reviews.',
    icon: <Smartphone className="h-10 w-10 text-blue-500" />,
    mainNav: 'Play Store',
    nestedNav: 'Bug Hunter',
  },
  {
    id: 'reviews',
    title: 'Analyze Product Reviews',
    tooltip: 'Turn Amazon and review-site text into themes and complaints.',
    icon: <MessageSquare className="h-10 w-10 text-emerald-500" />,
    mainNav: 'Play Store',
    nestedNav: 'Health Check',
  },
  {
    id: 'youtube',
    title: 'Analyze YouTube Comments',
    tooltip: 'Mine comments for hooks, questions, and trends.',
    icon: <Youtube className="h-10 w-10 text-red-500" />,
    mainNav: 'YouTube',
    nestedNav: 'Audience Signal Miner',
  },
]

interface OnboardingChooseToolProps {
  onSelectTool: (mainNav: string, nestedNav: string) => void
}

export function OnboardingChooseTool({ onSelectTool }: OnboardingChooseToolProps) {
  const { userPlan } = useAuth()
  const tier = userPlan?.tier ?? 'FREE'
  const isFree = tier === 'FREE'

  return (
    <div className="mx-auto max-w-4xl rounded-2xl border bg-card p-8 shadow-xl">
      <h2 className="text-xl font-bold text-center text-foreground mb-2">
        What can you analyze?
      </h2>
      <p className="text-center text-muted-foreground text-sm mb-2">
        Choose a tool to run your first extraction.
      </p>
      <p className="text-center text-muted-foreground text-xs mb-6">
        Hover over a card for details.
      </p>

      <div className="grid gap-6 sm:grid-cols-3">
        {CARDS.map((card) => (
          <ToolCard
            key={card.id}
            title={card.title}
            tooltip={isFree ? `${card.tooltip} Use your 1 AI report for a full summary.` : card.tooltip}
            icon={card.icon}
            onClick={() => onSelectTool(card.mainNav, card.nestedNav)}
          />
        ))}
      </div>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        Each extraction uses credits depending on data size. You can always buy more credits.
      </p>
    </div>
  )
}

function ToolCard({
  title,
  tooltip,
  icon,
  onClick,
}: {
  title: string
  tooltip: string
  icon: React.ReactNode
  onClick: () => void
}) {
  const [showTooltip, setShowTooltip] = useState(false)

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      className={cn(
        'relative flex flex-col items-center justify-center rounded-xl border-2 border-border bg-card p-8 text-center transition-all hover:border-primary hover:shadow-md min-h-[180px]'
      )}
    >
      <div className="mb-4">{icon}</div>
      <h3 className="font-semibold text-foreground">{title}</h3>
      {showTooltip && (
        <span
          className="absolute left-1/2 -translate-x-1/2 top-full z-10 mt-2 w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          role="tooltip"
        >
          {tooltip}
        </span>
      )}
    </button>
  )
}
