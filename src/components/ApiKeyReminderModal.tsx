import { X, Key, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { hasGoogleApiKey } from '@/lib/api'

interface ApiKeyReminderModalProps {
  onClose: () => void
  onGoToSettings: () => void
}

export function ApiKeyReminderModal({ onClose, onGoToSettings }: ApiKeyReminderModalProps) {
  const { apiKeyStatus } = useAuth()
  const hasKey = hasGoogleApiKey(apiKeyStatus)

  // Don't show if key is already saved
  if (hasKey) {
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full mx-4 border border-gray-200">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
              <Key className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-black">Add Your Google API Key</h2>
              <p className="text-sm text-gray-600">Required for YouTube and Google Maps tools</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          <p className="text-gray-700">
            To use YouTube Intelligence and Google Maps tools, you'll need a free Google API key. 
            This key works for both services.
          </p>
          
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-sm font-semibold text-blue-900 mb-2">Quick steps:</p>
            <ol className="text-sm text-blue-800 space-y-1 list-decimal list-inside">
              <li>Get a free API key from Google Cloud Console</li>
              <li>Enable Maps and YouTube APIs</li>
              <li>Add it in Settings</li>
            </ol>
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-600">
            <ExternalLink className="w-4 h-4" />
            <span>Detailed instructions are available in Settings</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-gray-200 bg-gray-50">
          <Button
            onClick={onClose}
            variant="outline"
            className="border-gray-300 text-gray-700 hover:bg-gray-100"
          >
            Skip for now
          </Button>
          <Button
            onClick={onGoToSettings}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Add it now
          </Button>
        </div>
      </div>
    </div>
  )
}

