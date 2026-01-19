import { useState, useEffect } from 'react'
import { Settings as SettingsIcon, Key, Eye, EyeOff, CheckCircle, X, Loader2, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { saveGoogleMapsApiKey, saveYouTubeApiKey, deleteGoogleMapsApiKey, deleteYouTubeApiKey, hasGoogleApiKey, getMaskedGoogleApiKey } from '@/lib/api'
import { cn } from '@/lib/utils'

export function Settings() {
  const { token, apiKeyStatus, refreshApiKeyStatus } = useAuth()
  const [googleApiKey, setGoogleApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [showInstructions, setShowInstructions] = useState(false)

  // Check if key is saved (same key for both Maps and YouTube)
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const maskedKey = getMaskedGoogleApiKey(apiKeyStatus)

  // Clear messages after 3 seconds
  useEffect(() => {
    if (success || error) {
      const timer = setTimeout(() => {
        setSuccess(null)
        setError(null)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [success, error])

  const handleSave = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    const trimmedKey = googleApiKey.trim()
    if (!trimmedKey || trimmedKey.length < 20) {
      setError('Please enter a valid Google API key')
      return
    }

    if (!trimmedKey.startsWith('AIza')) {
      setError('Invalid API key format. Google API keys start with "AIza"')
      return
    }

    setError(null)
    setIsSaving(true)

    try {
      // Save to both Google Maps and YouTube endpoints (same key for both)
      const [mapsResponse, youtubeResponse] = await Promise.all([
        saveGoogleMapsApiKey(token, trimmedKey),
        saveYouTubeApiKey(token, trimmedKey),
      ])
      
      if (mapsResponse.success && youtubeResponse.success) {
        setSuccess('Google API key saved successfully for Maps and YouTube')
        setGoogleApiKey('') // Clear input after saving
        await refreshApiKeyStatus()
      } else {
        const errorMsg = mapsResponse.message || youtubeResponse.message || 'Failed to save API key'
        setError(errorMsg)
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError('An unexpected error occurred while saving the API key')
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    if (!confirm('Are you sure you want to remove your saved Google API key? You will need to enter it again for Maps and YouTube workflows.')) {
      return
    }

    setError(null)
    setIsDeleting(true)

    try {
      // Delete from both Google Maps and YouTube endpoints
      const [mapsResponse, youtubeResponse] = await Promise.all([
        deleteGoogleMapsApiKey(token).catch(() => ({ success: true })), // Ignore errors if one doesn't exist
        deleteYouTubeApiKey(token).catch(() => ({ success: true })),
      ])
      
      if (mapsResponse.success || youtubeResponse.success) {
        setSuccess('Google API key removed successfully')
        await refreshApiKeyStatus()
      } else {
        const errorMsg = mapsResponse.message || youtubeResponse.message || 'Failed to remove API key'
        setError(errorMsg)
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError('An unexpected error occurred while removing the API key')
      }
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex items-start justify-between">
        <div className="flex-1">
          {/* Breadcrumb Pill */}
          <div className="mb-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-500/20 text-blue-400 border border-blue-500/30">
              Settings
            </span>
          </div>

          {/* Page Title */}
          <div className="flex items-center gap-3 mb-2">
            <SettingsIcon className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Settings</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Manage your API keys and account preferences.
          </p>
        </div>
      </div>

      {/* API Keys Section */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            1
          </div>
          <h2 className="text-2xl font-semibold text-black">API Keys</h2>
        </div>

        <div className="ml-12 space-y-6">
          {/* Google API Key (used for both Maps and YouTube) */}
          <div className="bg-white border border-gray-300 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Key className="w-5 h-5 text-gray-600" />
              <h3 className="text-lg font-semibold text-black">Google API Key</h3>
              {hasSavedKey && (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-600 border border-green-500/30">
                  <CheckCircle className="w-3 h-3 mr-1" />
                  Saved
                </span>
              )}
              {!hasSavedKey && (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-200 text-gray-600">
                  Not added
                </span>
              )}
            </div>

            <p className="text-sm text-gray-600">
              Used for Google Maps and YouTube Intelligence. The same Google API key works for both services. Stored securely for your account.
            </p>

            {/* Instructions Section */}
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setShowInstructions(!showInstructions)}
                className="w-full flex items-center justify-between p-4 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
              >
                <div className="flex items-center gap-2">
                  <ExternalLink className="w-4 h-4 text-gray-600" />
                  <span className="text-sm font-semibold text-black">How to get your free Google API key</span>
                </div>
                {showInstructions ? (
                  <ChevronUp className="w-4 h-4 text-gray-600" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-gray-600" />
                )}
              </button>
              {showInstructions && (
                <div className="p-4 bg-white border-t border-gray-200 space-y-4">
                  {/* Step 1: Get API Key */}
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-black">Step 1: Get Your Free API Key</h4>
                    <ol className="text-sm text-gray-700 space-y-2 list-decimal list-inside ml-2">
                      <li>
                        Open <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline font-medium">Google Cloud Console</a>
                      </li>
                      <li>Select your project (or create a new one)</li>
                      <li>Go to <strong>APIs & Services → Credentials</strong></li>
                      <li>Click <strong>Create Credentials → API Key</strong></li>
                      <li>Copy your API key (it starts with "AIza")</li>
                    </ol>
                  </div>

                  {/* Step 2: Enable APIs */}
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-black">Step 2: Enable Required APIs</h4>
                    <p className="text-sm text-gray-700">You need to enable both APIs for the key to work:</p>
                    
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
                      <div>
                        <p className="text-sm font-semibold text-blue-900 mb-1">Enable Google Maps APIs:</p>
                        <ol className="text-sm text-blue-800 space-y-1 list-decimal list-inside ml-2">
                          <li>Go to <strong>APIs & Services → Library</strong></li>
                          <li>Search for "Places API"</li>
                          <li>Click <strong>Enable</strong></li>
                          <li>Also enable <strong>Maps JavaScript API</strong> (for map visualization)</li>
                        </ol>
                      </div>
                      
                      <div className="pt-2 border-t border-blue-200">
                        <p className="text-sm font-semibold text-blue-900 mb-1">Enable YouTube API:</p>
                        <ol className="text-sm text-blue-800 space-y-1 list-decimal list-inside ml-2">
                          <li>Go to <strong>APIs & Services → Library</strong></li>
                          <li>Search for "YouTube Data API v3"</li>
                          <li>Click <strong>Enable</strong></li>
                        </ol>
                      </div>
                    </div>
                  </div>

                  {/* Important Notes */}
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                    <p className="text-xs font-semibold text-yellow-900 mb-1">Important Notes:</p>
                    <ul className="text-xs text-yellow-800 space-y-1 list-disc list-inside">
                      <li>Google provides free credits monthly (usually $200 worth)</li>
                      <li>The same API key works for both Maps and YouTube tools</li>
                      <li>Your key is stored securely and never exposed in logs</li>
                      <li>You can update or remove your key anytime from this page</li>
                    </ul>
                  </div>
                </div>
              )}
            </div>

            {hasSavedKey && maskedKey && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Saved API Key</p>
                    <p className="text-sm font-mono text-gray-800">{maskedKey}</p>
                  </div>
                  <Button
                    onClick={handleDelete}
                    disabled={isDeleting}
                    variant="outline"
                    size="sm"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  >
                    {isDeleting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Removing...
                      </>
                    ) : (
                      <>
                        <X className="w-4 h-4 mr-2" />
                        Remove
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {!hasSavedKey && (
              <div className="space-y-3">
                <div className="relative">
                  <Input
                    type={showKey ? 'text' : 'password'}
                    value={googleApiKey}
                    onChange={(e) => setGoogleApiKey(e.target.value)}
                    placeholder="Enter your Google API key"
                    className="bg-white text-black border-gray-300 pr-10"
                    disabled={isSaving}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                  >
                    {showKey ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <Button
                  onClick={handleSave}
                  disabled={isSaving || !googleApiKey.trim()}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Key className="w-4 h-4 mr-2" />
                      Save API Key
                    </>
                  )}
                </Button>
              </div>
            )}

            {hasSavedKey && (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">
                  To update your API key, remove the current one and add a new one.
                </p>
              </div>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-600 text-sm">
              {error}
            </div>
          )}

          {/* Success Message */}
          {success && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-green-600 text-sm">
              {success}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

