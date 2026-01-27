import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayName, getTierDisplayWithExpiry, hasReachedLimit, getRemainingCount } from '@/lib/tiers'
import { Button } from '@/components/ui/button'
import { ArrowUpRight, CheckCircle, X, AlertCircle } from 'lucide-react'
import { getAvailableReportTypes } from '@/lib/tiers'
import { CREDIT_TIERS } from '@/lib/credits'

export function PlanBilling() {
  const { userPlan, credits } = useAuth()
  
  if (!userPlan) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold text-black">Plan & Billing</h1>
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
          <p className="text-gray-600">Loading plan information...</p>
        </div>
      </div>
    )
  }

  const tier = userPlan.tier // Effective tier (FREE if expired)
  const expiryDate = userPlan.expiry_date
  const tierExpired = userPlan.tier_expired || false
  const storedTier = userPlan.stored_tier || tier // Original tier before expiry
  const availableReportTypes = userPlan.entitlements.allowed_report_types || getAvailableReportTypes(tier)
  
  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return null
    try {
      return new Date(dateStr).toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      })
    } catch {
      return dateStr
    }
  }

  const handleUpgrade = () => {
    window.open('https://blitzresearch.netlify.app/landingpage.html#pricing', '_blank')
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold text-black mb-2">Plan & Billing</h1>
        <p className="text-gray-600">Manage your subscription and view usage limits</p>
      </div>

      {/* Current Plan */}
      <div className="bg-white border border-gray-200 rounded-lg p-6">
        {tierExpired && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
            <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-amber-900">
                Your {getTierDisplayName(storedTier)} plan has expired
              </p>
              <p className="text-xs text-amber-700 mt-1">
                You're currently on the Free plan. Renew your subscription to restore access to all features.
              </p>
            </div>
          </div>
        )}
        
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-semibold text-black">Current Plan</h2>
            <p className="text-sm text-gray-600 mt-1">
              {getTierDisplayWithExpiry(userPlan)} Plan
            </p>
          </div>
          <div className={`px-4 py-2 rounded-lg border ${
            tierExpired 
              ? 'bg-amber-50 border-amber-200' 
              : 'bg-blue-50 border-blue-200'
          }`}>
            <span className={`font-semibold ${
              tierExpired ? 'text-amber-900' : 'text-blue-900'
            }`}>
              {getTierDisplayWithExpiry(userPlan)}
            </span>
          </div>
        </div>

        {expiryDate && (
          <div className="mt-4 pt-4 border-t border-gray-200">
            <p className={`text-sm ${tierExpired ? 'text-amber-700' : 'text-gray-600'}`}>
              <span className="font-medium">
                {tierExpired ? 'Expired:' : 'Expires:'}
              </span> {formatDate(expiryDate) || expiryDate}
            </p>
          </div>
        )}
      </div>

      {/* Credits Balance */}
      <div className="bg-white border border-gray-200 rounded-lg p-6">
        <h2 className="text-xl font-semibold text-black mb-4">Credits Balance</h2>
        <div className="text-3xl font-bold text-gray-900 mb-2">
          {credits.toLocaleString()} credits
        </div>
        <p className="text-sm text-gray-600">
          Credits are used when generating AI reports. Extraction and CSV downloads are always free.
        </p>
      </div>

      {/* Available Features */}
      <div className="bg-white border border-gray-200 rounded-lg p-6">
        <h2 className="text-xl font-semibold text-black mb-4">Available Report Types</h2>
        <div className="space-y-3">
          {['QUICK', 'STANDARD', 'DEEP'].map((type) => {
            const isAvailable = availableReportTypes.includes(type as any)
            const credits = CREDIT_TIERS[type as 'QUICK' | 'STANDARD' | 'DEEP'].credits
            
            return (
              <div key={type} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                <div className="flex items-center gap-3">
                  {isAvailable ? (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  ) : (
                    <X className="w-5 h-5 text-gray-400" />
                  )}
                  <span className={`font-medium ${isAvailable ? 'text-black' : 'text-gray-400'}`}>
                    {type} ({credits} credits)
                  </span>
                </div>
                {!isAvailable && (
                  <span className="text-xs text-gray-500">
                    {type === 'STANDARD' ? 'Starter+' : type === 'DEEP' ? 'Starter+' : 'Free+'}
                  </span>
                )}
              </div>
            )
          })}
        </div>
        {tierExpired && (
          <p className="text-xs text-amber-600 mt-3">
            Renew your {getTierDisplayName(storedTier)} subscription to restore access to all report types.
          </p>
        )}
      </div>

      {/* Usage Limits (for Free/Starter) */}
      {tier !== 'PRO' && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h2 className="text-xl font-semibold text-black mb-4">Usage Limits</h2>
          <div className="space-y-4">
            {userPlan.entitlements.limits.raw_extractions !== undefined && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-700">Raw Extractions</span>
                  <span className="text-sm text-gray-600">
                    {userPlan.entitlements.usage.raw_extractions || 0} / {userPlan.entitlements.limits.raw_extractions}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, ((userPlan.entitlements.usage.raw_extractions || 0) / userPlan.entitlements.limits.raw_extractions) * 100)}%`
                    }}
                  />
                </div>
                {hasReachedLimit(userPlan.entitlements, 'raw_extractions') && (
                  <p className="text-xs text-red-600 mt-1">Limit reached. Upgrade to continue.</p>
                )}
              </div>
            )}
            
            {userPlan.entitlements.limits.quick_reports !== undefined && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-700">Quick Reports</span>
                  <span className="text-sm text-gray-600">
                    {userPlan.entitlements.usage.quick_reports || 0} / {userPlan.entitlements.limits.quick_reports}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, ((userPlan.entitlements.usage.quick_reports || 0) / userPlan.entitlements.limits.quick_reports) * 100)}%`
                    }}
                  />
                </div>
                {hasReachedLimit(userPlan.entitlements, 'quick_reports') && (
                  <p className="text-xs text-red-600 mt-1">Limit reached. Upgrade to continue.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Upgrade/Renew CTA */}
      {(tier !== 'PRO' || tierExpired) && (
        <div className={`bg-gradient-to-r border-2 rounded-lg p-6 ${
          tierExpired 
            ? 'from-amber-50 to-orange-50 border-amber-200' 
            : 'from-blue-50 to-purple-50 border-blue-200'
        }`}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-1">
                {tierExpired 
                  ? `Renew ${getTierDisplayName(storedTier)} Plan`
                  : tier === 'FREE' 
                    ? 'Upgrade to Starter or Pro' 
                    : 'Upgrade to Pro'
                }
              </h3>
              <p className="text-sm text-gray-600">
                {tierExpired
                  ? 'Restore access to all features and report types.'
                  : 'Unlock more report types, higher limits, and advanced features.'
                }
              </p>
            </div>
            <Button
              onClick={handleUpgrade}
              className={`text-white ${
                tierExpired 
                  ? 'bg-amber-600 hover:bg-amber-700' 
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {tierExpired ? 'Renew Plan' : 'View Pricing'}
              <ArrowUpRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

