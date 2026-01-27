import { useAuth } from '@/contexts/AuthContext'
import { CREDIT_TIERS } from '@/lib/credits'
import { canUseReportType, type ReportType } from '@/lib/tiers'
import { Lock } from 'lucide-react'

interface ReportTypeSelectorProps {
  selectedType: ReportType
  onSelect: (type: ReportType) => void
  className?: string
}

export function ReportTypeSelector({ selectedType, onSelect, className = '' }: ReportTypeSelectorProps) {
  const { userPlan } = useAuth()
  
  const reportTypes: Array<{ type: ReportType; label: string; credits: number }> = [
    { type: 'QUICK', label: 'Quick', credits: CREDIT_TIERS.QUICK.credits },
    { type: 'STANDARD', label: 'Standard', credits: CREDIT_TIERS.STANDARD.credits },
    { type: 'DEEP', label: 'Deep', credits: CREDIT_TIERS.DEEP.credits }
  ]

  const isAllowed = (type: ReportType) => {
    if (!userPlan) return type === 'QUICK' // Default to QUICK if no plan
    return canUseReportType(userPlan.entitlements, type)
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <label className="text-sm font-medium text-gray-700">Report Type</label>
      <div className="flex flex-wrap gap-2">
        {reportTypes.map(({ type, label, credits }) => {
          const allowed = isAllowed(type)
          const isSelected = selectedType === type
          
          return (
            <button
              key={type}
              type="button"
              onClick={() => allowed && onSelect(type)}
              disabled={!allowed}
              className={`
                px-4 py-2 rounded-lg text-sm font-medium transition-all
                ${isSelected 
                  ? 'bg-blue-600 text-white shadow-md' 
                  : allowed
                  ? 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  : 'bg-gray-50 text-gray-400 cursor-not-allowed opacity-60'
                }
                ${!allowed && 'relative'}
              `}
              title={!allowed ? `Available on ${type === 'QUICK' ? 'Free+' : type === 'STANDARD' ? 'Starter+' : 'Starter+'} plan` : undefined}
            >
              <span className="flex items-center gap-2">
                {label} ({credits} credits)
                {!allowed && <Lock className="w-3 h-3" />}
              </span>
            </button>
          )
        })}
      </div>
      {selectedType && !isAllowed(selectedType) && (
        <p className="text-xs text-amber-600 mt-1">
          This report type requires a higher plan. Upgrade to continue.
        </p>
      )}
    </div>
  )
}

