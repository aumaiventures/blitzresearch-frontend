import { createContext, useContext, useState, ReactNode, useEffect, useCallback } from 'react'
import { getApiKeyStatus, getUserPlan, type ApiKeyStatus, type UserPlanResponse } from '@/lib/api'
import type { UserPlan } from '@/lib/tiers'

interface AuthContextType {
  token: string | null
  credits: number
  apiKeyStatus: ApiKeyStatus | null
  userPlan: UserPlan | null
  setToken: (token: string | null) => void
  setCredits: (credits: number) => void
  refreshApiKeyStatus: () => Promise<void>
  refreshUserPlan: () => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => {
    return localStorage.getItem('blitzresearch_token')
  })
  // Don't initialize credits from localStorage - always fetch fresh from API
  // This prevents stale data (e.g., showing 200 when DB has 100)
  const [credits, setCreditsState] = useState<number>(0)
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus | null>(null)
  const [userPlan, setUserPlan] = useState<UserPlan | null>(null)

  const refreshUserPlan = useCallback(async (authToken?: string | null) => {
    const tokenToUse = authToken ?? token
    if (!tokenToUse) {
      setUserPlan(null)
      return
    }
    try {
      const plan = await getUserPlan(tokenToUse)
      // Map API response to UserPlan format
      // Backend returns effective tier (FREE if expired), but we also store original tier
      setUserPlan({
        tier: plan.tier, // Effective tier (already adjusted by backend if expired)
        credits_balance: plan.credits_balance,
        email: plan.email, // User's primary email
        entitlements: {
          features: plan.entitlements.features || {},
          allowed_report_types: plan.entitlements.allowed_report_types || ['QUICK'],
          limits: plan.entitlements.limits || {},
          usage: plan.entitlements.usage || {}
        },
        expiry_date: plan.expiry_date || null,
        tier_expired: plan.tier_expired || false,
        stored_tier: plan.stored_tier || plan.tier // Original tier before expiry check
      })
      // Also update credits from plan (this is the source of truth)
      // Clear localStorage first to prevent stale data, then set fresh value
      localStorage.removeItem('blitzresearch_credits')
      setCredits(plan.credits_balance)
    } catch (err) {
      // Silently fail - user plan is optional, fallback to default
      console.error('Failed to fetch user plan:', err)
      setUserPlan(null)
    }
  }, [token])

  const refreshApiKeyStatus = useCallback(async (authToken?: string | null) => {
    const tokenToUse = authToken ?? token
    if (!tokenToUse) {
      setApiKeyStatus(null)
      return
    }
    try {
      const status = await getApiKeyStatus(tokenToUse)
      setApiKeyStatus(status)
    } catch (err) {
      // Silently fail - API key status is optional
      console.error('Failed to fetch API key status:', err)
      setApiKeyStatus(null)
    }
  }, [token])

  const setToken = (newToken: string | null) => {
    if (newToken) {
      localStorage.setItem('blitzresearch_token', newToken)
      setTokenState(newToken)
      // Fetch API key status and user plan when token is set
      refreshApiKeyStatus(newToken)
      refreshUserPlan(newToken)
    } else {
      localStorage.removeItem('blitzresearch_token')
      setTokenState(null)
      setApiKeyStatus(null)
      setUserPlan(null)
    }
  }

  const setCredits = (newCredits: number | undefined | null) => {
    // Only update if we have a valid number
    if (typeof newCredits === 'number' && !isNaN(newCredits)) {
      localStorage.setItem('blitzresearch_credits', newCredits.toString())
      setCreditsState(newCredits)
    }
  }

  const logout = () => {
    setToken(null)
    setCredits(0)
    setApiKeyStatus(null)
    setUserPlan(null)
    localStorage.removeItem('blitzresearch_token')
    localStorage.removeItem('blitzresearch_credits')
  }

  // Fetch API key status and user plan on mount if token exists
  useEffect(() => {
    if (token) {
      refreshApiKeyStatus()
      refreshUserPlan()
    }
  }, [token, refreshApiKeyStatus, refreshUserPlan])

  return (
    <AuthContext.Provider value={{ token, credits, apiKeyStatus, userPlan, setToken, setCredits, refreshApiKeyStatus, refreshUserPlan, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}



