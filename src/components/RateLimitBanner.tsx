import { useEffect, useState } from 'react'
import { Clock, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCountdown } from '@/lib/rateLimit'
import type { RateLimitInfo } from '@/lib/rateLimit'

interface RateLimitBannerProps {
  rateLimitInfo: RateLimitInfo
  onRetry: () => void
  onDismiss?: () => void
}

export function RateLimitBanner({ rateLimitInfo, onRetry, onDismiss }: RateLimitBannerProps) {
  const [secondsRemaining, setSecondsRemaining] = useState(rateLimitInfo.retryAfterSeconds)
  const [canRetry, setCanRetry] = useState(false)

  useEffect(() => {
    if (secondsRemaining <= 0) {
      setCanRetry(true)
      return
    }

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          setCanRetry(true)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [secondsRemaining])

  const getBannerColor = () => {
    switch (rateLimitInfo.type) {
      case 'RATE_LIMIT':
        return 'bg-yellow-50 border-yellow-200 text-yellow-800'
      case 'SERVER_BUSY':
        return 'bg-orange-50 border-orange-200 text-orange-800'
      case 'PLAYSTORE_RATE_LIMIT':
        return 'bg-red-50 border-red-200 text-red-800'
      default:
        return 'bg-yellow-50 border-yellow-200 text-yellow-800'
    }
  }

  return (
    <div className={`${getBannerColor()} border rounded-lg p-4 flex items-start gap-3`}>
      <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
      <div className="flex-1">
        <div className="font-semibold mb-1">Rate Limit</div>
        <div className="text-sm">
          {rateLimitInfo.message}
          {!canRetry && (
            <span className="font-mono font-semibold ml-1">
              {formatCountdown(secondsRemaining)}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {canRetry ? (
          <Button
            onClick={onRetry}
            size="sm"
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Retry Now
          </Button>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <Clock className="w-4 h-4" />
            <span className="font-mono font-semibold">{formatCountdown(secondsRemaining)}</span>
          </div>
        )}
        {onDismiss && (
          <Button
            onClick={onDismiss}
            variant="outline"
            size="sm"
            className="border-gray-300"
          >
            Dismiss
          </Button>
        )}
      </div>
    </div>
  )
}

