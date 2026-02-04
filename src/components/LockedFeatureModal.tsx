import { X, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface LockedFeatureModalProps {
  isOpen: boolean
  onClose: () => void
  onUpgrade: () => void
  title: string
  message: string
  ctaLabel?: string
}

export function LockedFeatureModal({
  isOpen,
  onClose,
  onUpgrade,
  title,
  message,
  ctaLabel = 'Upgrade to Pro'
}: LockedFeatureModalProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-xl">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
              <Lock className="w-6 h-6 text-amber-600" />
            </div>
            <h2 className="text-xl font-bold text-black">{title}</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-gray-600 mb-6">{message}</p>

        <div className="flex gap-3">
          <Button
            onClick={onClose}
            className="flex-1 bg-gray-600 hover:bg-gray-700 text-white"
          >
            Close
          </Button>
          <Button
            onClick={onUpgrade}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
          >
            {ctaLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

