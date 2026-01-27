import { useState } from 'react'
import { Zap, Eye, EyeOff, HelpCircle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { verifyToken } from '@/lib/api'

interface LoginProps {
  onLogin: () => void
}

export function Login({ onLogin }: LoginProps) {
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { setToken: setAuthToken, setCredits } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    try {
      const response = await verifyToken(token)
      if (response.valid) {
        setAuthToken(token)
        setCredits(response.credits_remaining)
        // Small delay to ensure state is updated
        setTimeout(() => {
          onLogin()
        }, 100)
      } else {
        setError('Invalid token')
      }
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'Invalid token') {
          setError('Invalid token. Please check your access token.')
        } else if (err.message === 'Connection error') {
          setError('Connection error. Please check your internet and try again.')
        } else {
          setError('An error occurred. Please try again.')
        }
      } else {
        setError('An unexpected error occurred.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  const patternUrl = "data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%239C92AC' fill-opacity='0.02'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E"

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      {/* Dark blurred gradient background */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-purple-900/20 to-blue-900/30">
        <div 
          className="absolute inset-0 opacity-20"
          style={{ backgroundImage: `url('${patternUrl}')` }}
        ></div>
      </div>

      {/* Glass card */}
      <div className="relative z-10 w-full max-w-md mx-4">
        <div className="bg-[#1a1d29]/90 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl p-8 relative">
          {/* Help icon - positioned on right side */}
          <div className="absolute top-8 right-8">
            <button className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center transition-colors">
              <HelpCircle className="w-4 h-4 text-gray-400" />
            </button>
          </div>

          {/* Logo */}
          <div className="flex justify-center mb-6 mt-2">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-500/20 to-blue-600/20 flex items-center justify-center border border-blue-500/30 shadow-[0_0_30px_rgba(59,130,246,0.4)]">
              <Zap className="w-8 h-8 text-blue-400" fill="currentColor" style={{ filter: 'drop-shadow(0 0 8px rgba(96, 165, 250, 0.8))' }} />
            </div>
          </div>

          {/* Title */}
          <div className="text-center mb-2">
            <h1 className="text-3xl font-semibold">
              <span className="text-blue-400">BlitzResearch</span>{' '}
              <span className="text-white">Suite</span>
            </h1>
          </div>

          {/* Subtitle */}
          <p className="text-center text-gray-300 text-sm mb-8">
            Research Intelligence Console
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Access Token Label */}
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="token" className="text-sm font-medium text-white">
                Access Token
              </label>
            </div>

            {/* Token Input */}
            <div className="relative">
              <Input
                id="token"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Enter your access token"
                className="pr-10 bg-[#0f1117]/60 border-white/10 text-white placeholder:text-gray-400 focus-visible:ring-blue-500/50 focus-visible:border-blue-500/50 h-12"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors p-1"
              >
                {showToken ? (
                  <EyeOff className="w-5 h-5" />
                ) : (
                  <Eye className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">
                {error}
              </div>
            )}

            {/* Verify & Enter Button */}
            <Button
              type="submit"
              disabled={isLoading || !token.trim()}
              className="w-full bg-gradient-to-r from-blue-500 via-cyan-500 to-emerald-500 hover:from-blue-600 hover:via-cyan-600 hover:to-emerald-600 text-white font-medium py-6 rounded-lg shadow-lg shadow-blue-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>Verifying...</>
              ) : (
                <>
                  <Zap className="w-4 h-4 mr-2" fill="currentColor" />
                  Verify & Enter
                </>
              )}
            </Button>

            {/* Helper Text */}
            <div className="text-center text-sm text-gray-300 pt-2 space-y-2">
              <div>
                Where do I get my token?{' '}
                <a
                  href="mailto:blitzresearch.help@gmail.com"
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2 transition-colors"
                >
                  Contact support
                </a>
              </div>
              <div>
                <a
                  href="https://blitzresearch.netlify.app/landingpage.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2 transition-colors"
                >
                  Visit our website
                </a>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

