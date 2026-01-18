import { createContext, useContext, useState, ReactNode, useEffect, useCallback } from 'react'
import { getApiKeyStatus, type ApiKeyStatus } from '@/lib/api'

interface AuthContextType {
  token: string | null
  credits: number
  apiKeyStatus: ApiKeyStatus | null
  setToken: (token: string | null) => void
  setCredits: (credits: number) => void
  refreshApiKeyStatus: () => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => {
    return localStorage.getItem('blitzresearch_token')
  })
  const [credits, setCreditsState] = useState<number>(() => {
    const stored = localStorage.getItem('blitzresearch_credits')
    return stored ? parseInt(stored, 10) : 0
  })
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus | null>(null)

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
      // Fetch API key status when token is set
      refreshApiKeyStatus(newToken)
    } else {
      localStorage.removeItem('blitzresearch_token')
      setTokenState(null)
      setApiKeyStatus(null)
    }
  }

  const setCredits = (newCredits: number) => {
    localStorage.setItem('blitzresearch_credits', newCredits.toString())
    setCreditsState(newCredits)
  }

  const logout = () => {
    setToken(null)
    setCredits(0)
    setApiKeyStatus(null)
    localStorage.removeItem('blitzresearch_token')
    localStorage.removeItem('blitzresearch_credits')
  }

  // Fetch API key status on mount if token exists
  useEffect(() => {
    if (token) {
      refreshApiKeyStatus()
    }
  }, [token, refreshApiKeyStatus])

  return (
    <AuthContext.Provider value={{ token, credits, apiKeyStatus, setToken, setCredits, refreshApiKeyStatus, logout }}>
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



