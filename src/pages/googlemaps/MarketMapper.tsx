import { useState, useEffect, useRef } from 'react'
import { Map, Download, Rocket, CheckCircle, Loader2, FileDown, ExternalLink, Copy, MapPin, ChevronDown, ChevronUp, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlReport } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, estimateCredits, getExactCreditEstimate, formatCreditsUsed, DataSizeBucket, ReportType } from '@/lib/credits'
import { 
  extractGoogleMapsMarketData,
  generateGoogleMapsMarketReport,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  getGoogleMapsApiKey,
  getYouTubeApiKey,
  getApiKeyStatus,
  hasGoogleApiKey,
  getMaskedGoogleApiKey,
  type GoogleMapsMarketDataResponse,
  type GoogleMapsMarketReportResponse
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { marketMapperConfig } from '@/lib/reportPreviewConfigs'
import { generateMarketMapperPreview, type PreviewJson } from '@/lib/previewUtils'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isFreeExtractionLimitReached, isFreeReportLimitReached } from '@/lib/tiers'

import { GoogleMapsAnalytics } from '@/components/GoogleMapsAnalytics'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface MarketMapperProps {
  navigationContext?: NavigationContext | null
}

type CoverageMode = 'quick' | 'full'
type CoverageSize = 'small' | 'medium' | 'large' | 'city-wide'
type MapView = 'places' | 'heat' | 'white_space' | 'clusters'
type HeatMode = 'supply' | 'attention'

declare global {
  interface Window {
    google: any
  }
}

export function MarketMapper({ navigationContext }: MarketMapperProps = {}) {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [mapView, setMapView] = useState<MapView>('places')
  const [heatMode, setHeatMode] = useState<HeatMode>('supply')
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  
  // Step 1: Google API Key (same for Maps and YouTube)
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState('')
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true) // Default ON
  const [fullApiKeyForScript, setFullApiKeyForScript] = useState<string>('') // Full key for script loading only
  const [isSavingKey, setIsSavingKey] = useState(false)

  // Debug: Log API key status changes
  useEffect(() => {
    console.log('🔑 [Market Mapper] API Key Status Changed:', {
      apiKeyStatus,
      hasSavedKey,
      google_maps: apiKeyStatus?.google_maps,
      masked_key: apiKeyStatus?.google_maps?.masked_key
    })
  }, [apiKeyStatus, hasSavedKey])
  
  // Step 2: Inputs
  const [query, setQuery] = useState('')
  const [geography, setGeography] = useState('')

  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      
      // Pre-fill query (location + category)
      if (prefillData.query) {
        setQuery(prefillData.query)
      }
    }
  }, [navigationContext])

  // Fetch full API key when saved key exists (for script loading) - try Maps first, then YouTube
  useEffect(() => {
    const fetchFullKey = async () => {
      if (hasSavedKey && token && !fullApiKeyForScript) {
        try {
          // Try Maps endpoint first
          let response
          try {
            response = await getGoogleMapsApiKey(token)
          } catch {
            // If Maps fails, try YouTube endpoint (same key)
            response = await getYouTubeApiKey(token)
          }
          if (response.api_key) {
            setFullApiKeyForScript(response.api_key)
            // Don't set googleMapsApiKey to full key - keep it masked in UI
          }
        } catch (err) {
          console.error('Failed to fetch full API key for script loading:', err)
          // Silently fail - user can still enter key manually
        }
      }
    }
    fetchFullKey()
  }, [hasSavedKey, token, fullApiKeyForScript])
  
  // Step 3: Coverage
  const [coverageMode, setCoverageMode] = useState<CoverageMode>('quick')
  const [maxResults, setMaxResults] = useState(120) // For full scan mode
  const [coverageSize, setCoverageSize] = useState<CoverageSize>('medium') // For full scan mode
  
  // Extracted data
  const [extractedData, setExtractedData] = useState<GoogleMapsMarketDataResponse | null>(null)
  
  // Report preview state
  const [reportStatus, setReportStatus] = useState<'extracted' | 'preview' | 'full'>('extracted')
  const [previewJson, setPreviewJson] = useState<PreviewJson | null>(null)
  
  // Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [creditBreakdown, setCreditBreakdown] = useState<{
    base_credits?: number
    data_size_bucket?: DataSizeBucket
    credits_used?: number
    report_type?: ReportType
  } | null>(null)
  
  // Map panning
  const [panToCoords, setPanToCoords] = useState<{ lat: number; lng: number } | null>(null)

  // Load Google Maps script for autocomplete and visualization
  useEffect(() => {
    // Use full key for script if saved, otherwise use user-entered key
    const apiKey = hasSavedKey ? fullApiKeyForScript : googleMapsApiKey?.trim()
    if (!apiKey || apiKey.length < 20) return

    const existingScript = document.querySelector(`script[src*="maps.googleapis.com"]`)
    if (existingScript) {
      const existingSrc = existingScript.getAttribute('src') || ''
      const existingKey = existingSrc.match(/key=([^&]+)/)?.[1]
      // Check if script has both places and visualization libraries
      if (existingKey === apiKey && existingSrc.includes('libraries=places') && existingSrc.includes('visualization')) {
        return // Script already loaded with required libraries
      }
      // If script exists but doesn't have visualization, remove it and reload
      if (existingScript.parentNode) {
        existingScript.parentNode.removeChild(existingScript)
      }
    }

    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places,visualization`
    script.async = true
    script.defer = true
    script.onload = () => {
      window.google = (window as any).google
      console.log('✅ [Market Mapper] Google Maps script loaded with places and visualization libraries')
    }
    script.onerror = () => {
      console.error('❌ [Market Mapper] Failed to load Google Maps script')
    }
    document.head.appendChild(script)

    return () => {
      const scriptToRemove = document.querySelector(`script[src*="maps.googleapis.com"]`)
      if (scriptToRemove && scriptToRemove.getAttribute('src')?.includes(apiKey)) {
        if (scriptToRemove.parentNode) {
          scriptToRemove.parentNode.removeChild(scriptToRemove)
        }
      }
    }
  }, [googleMapsApiKey, hasSavedKey, fullApiKeyForScript])

  // Calculate API call estimate
  const getApiCallEstimate = (): number => {
    if (coverageMode === 'quick') {
      return 1 // Single search point
    } else {
      // Full scan - depends on coverage size
      const sizeMap = {
        'small': 5,
        'medium': 15,
        'large': 30,
        'city-wide': 50
      }
      return sizeMap[coverageSize]
    }
  }

  const getPlacesEstimate = (): number => {
    if (coverageMode === 'quick') {
      return 60
    } else {
      // For full scan, estimate based on API calls (each can return ~20 places)
      // But cap at the maxResults slider value
      const apiCalls = getApiCallEstimate()
      const estimatedFromCalls = apiCalls * 20
      return Math.min(maxResults, estimatedFromCalls)
    }
  }

  const handleExtract = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    // Check if we have a saved key or a provided key
    const providedKey = googleMapsApiKey.trim()
    if (!hasSavedKey && !providedKey) {
      setError('Please enter your Google API key (used for both Maps and YouTube)')
      return
    }

    if (!hasSavedKey && providedKey && (!providedKey.startsWith('AIza') || providedKey.length < 20)) {
      setError('Invalid API key. Please enter a valid Google API key.')
      return
    }

    if (!query.trim()) {
      setError('Please enter a query')
      return
    }

    if (!geography.trim()) {
      setError('Please enter a geography (location, Google Maps link, or lat,lng)')
      return
    }

    setError(null)
    setIsExtracting(true)

    try {
      // If user provided a new key and wants to save it, save it first
      if (!hasSavedKey && providedKey && saveKeyToAccount) {
        setIsSavingKey(true)
        try {
          console.log('💾 [Market Mapper] Saving Google API key to account (both Maps and YouTube)...')
          // Save to both endpoints since it's the same key
          const [mapsResponse, youtubeResponse] = await Promise.all([
            saveGoogleMapsApiKey(token, providedKey),
            saveYouTubeApiKey(token, providedKey),
          ])
          console.log('✅ [Market Mapper] API key save response:', { mapsResponse, youtubeResponse })
          
          // Wait for status refresh to complete
          await refreshApiKeyStatus()
          
          // Verify the key was saved (check either Maps or YouTube since it's the same key)
          const updatedStatus = await getApiKeyStatus(token)
          console.log('✅ [Market Mapper] Updated API key status:', updatedStatus)
          
          if (!hasGoogleApiKey(updatedStatus)) {
            console.warn('⚠️ [Market Mapper] API key status not updated after save')
            setError('API key saved but status not updated. Please refresh the page.')
          } else {
            console.log('✅ [Market Mapper] API key successfully saved and verified')
          }
        } catch (saveErr) {
          console.error('❌ [Market Mapper] Failed to save API key:', saveErr)
          setError(`Failed to save API key: ${saveErr instanceof Error ? saveErr.message : 'Unknown error'}`)
          setIsSavingKey(false)
          return // Don't proceed with extraction if save fails
        } finally {
          setIsSavingKey(false)
        }
      }

      const maxPlaces = coverageMode === 'quick' ? 60 : maxResults
      
      console.log('🔍 [Market Mapper] Extraction payload:', {
        coverageMode,
        maxPlaces,
        maxResults,
        coverageSize: coverageMode === 'full' ? coverageSize : undefined
      })
      
      const payload: any = {
        token,
        query: query.trim(),
        geography: geography.trim(), // Backend will resolve this to center + bbox
        max_places: maxPlaces,
        coverage_mode: coverageMode,
      }

      // Only send api_key if user provided a new one (not saved)
      // If saved, backend should fetch it from user profile
      if (!hasSavedKey && providedKey) {
        payload.api_key = providedKey
      }

      if (coverageMode === 'full') {
        payload.coverage_size = coverageSize
      }

      const response = await extractGoogleMapsMarketData(payload)
      
      console.log('🔍 [Market Mapper] Extraction response:', {
        placesCount: response.places?.length || 0,
        dataPlacesCount: response.data?.places?.length || 0,
        resultsCount: response.results?.length || 0,
        stats: response.stats,
        coverageMode,
        maxPlacesRequested: maxPlaces
      })
      
      // Check if places are in a different location
      if (!response.places || response.places.length === 0) {
        if (response.data?.places) {
          response.places = response.data.places
        }
        if (response.results) {
          response.places = response.results
        }
      }
      
      // Ensure places is an array
      if (!Array.isArray(response.places)) {
        response.places = []
      }
      
      console.log('🔍 [Market Mapper] Final places count after processing:', response.places.length)
      
      setExtractedData(response)
      setReportHtml(null)
      
      // Generate preview
      const places = response.places || response.data?.places || response.results || []
      const preview = generateMarketMapperPreview(places)
      setPreviewJson(preview)
      setReportStatus('extracted')
    } catch (err) {
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Google API')) {
          setError('Google API quota/billing error. Please check your API key and billing.')
        } else if (err.message.includes('Network error') || err.message.includes('CORS')) {
          setError('Backend unreachable / CORS error. Please check your connection.')
        } else {
          setError(err.message || 'Extraction failed. Please try again.')
        }
      } else {
        setError('An unexpected error occurred during extraction.')
      }
    } finally {
      setIsExtracting(false)
    }
  }

  const confirmGenerateReport = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    if (!extractedData) {
      setError('Please extract data first')
      return
    }

    // Estimate credits based on places count
    const placesCount = extractedData.places?.length || 0
    const creditEstimate = estimateCredits(placesCount, 'places', 'DEEP')
    const estimatedCredits = creditEstimate ? getExactCreditEstimate('DEEP', creditEstimate.bucket) : CREDIT_TIERS.DEEP.credits
    const isLargeDataset = creditEstimate?.bucket === 'LARGE'
    const isDatasetExceeded = creditEstimate?.bucket === 'EXCEEDED'
    
    if (!hasEnoughCredits(credits, 'DEEP', isLargeDataset)) {
      setError(`Insufficient credits. Need ${estimatedCredits} credits.`)
      return
    }

    setError(null)
    setIsGenerating(true)

    try {
      // The report endpoint needs the extracted places data, not just input parameters
      if (!extractedData.places || extractedData.places.length === 0) {
        throw new Error('No places data available. Please extract data first.')
      }

      const payload: any = {
        token,
        places: extractedData.places, // REQUIRED - pass the extracted places
        query: query.trim(),
        report_type: 'DEEP', // 20 credits
      }

      // Include resolved_geography if available from extraction response
      if (extractedData.resolved_geography) {
        payload.resolved_geography = extractedData.resolved_geography
      }

      // Include stats if available
      if (extractedData.stats) {
        payload.stats = extractedData.stats
      }

      const response = await generateGoogleMapsMarketReport(payload)
      
      // Backend now returns computed data in response.computed
      // Merge computed data from report into extracted data
      if (response.computed && extractedData) {
        extractedData.computed = response.computed
        setExtractedData({ ...extractedData })
      }
      
      const htmlReport = markdownToHtmlReport(
        response.report,
        `Market Presence: ${query}`,
        extractedData.places?.length || 0,
        undefined,
        extractedData.stats?.results_total || extractedData.total_places || 0,
        undefined,
        undefined,
        undefined,
        '📍 GOOGLE MAPS MARKET MAPPER' // Custom title for Maps reports
      )
      
      // Store credit breakdown
      setCreditBreakdown({
        base_credits: response.base_credits,
        data_size_bucket: response.data_size_bucket,
        credits_used: response.credits_used,
        report_type: response.report_type,
      })
      
      setReportHtml(htmlReport)
      setCredits(response.credits_remaining)
      setReportStatus('full')
      
      console.log('💾 [Market Mapper] Report generated, analytics updated:', {
        hasGridCells: !!(response.analytics?.grid?.cells?.length),
        hasClusters: !!(response.analytics?.clusters?.length),
        gridCellsCount: response.analytics?.grid?.cells?.length || 0,
        clustersCount: response.analytics?.clusters?.length || 0
      })
    } catch (err) {
      console.error('❌ [Market Mapper] Report generation failed:', err)
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Insufficient credits')) {
          setError(`Insufficient credits. Need 15 credits.`)
        } else if (err.message.includes('Google API')) {
          setError('Google API quota/billing error. Please check your API key and billing.')
        } else {
          setError(err.message || 'Report generation failed. Please try again.')
        }
      } else {
        setError('An unexpected error occurred during report generation.')
      }
    } finally {
      setIsGenerating(false)
    }
  }

  const handleDownloadCSV = () => {
    if (!extractedData?.csv_data || extractedData.csv_data.length === 0) {
      setError('No data to download')
      return
    }

    const headers = Object.keys(extractedData.csv_data[0])
    const csvContent = [
      headers.join(','),
      ...extractedData.csv_data.map((row: any) =>
        headers.map(header => {
          const value = row[header]
          if (value === null || value === undefined) return ''
          const stringValue = String(value)
          return stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')
            ? `"${stringValue.replace(/"/g, '""')}"`
            : stringValue
        }).join(',')
      )
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `google-maps-market-data-${Date.now()}.csv`
    link.click()
  }

  const handleDownloadReport = () => {
    if (!reportHtml) return

    const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `market-presence-report-${Date.now()}.html`
    link.click()
  }

  const handlePanToLocation = (lat: number, lng: number) => {
    setPanToCoords({ lat, lng })
    setMapView('places')
    setTimeout(() => setPanToCoords(null), 100)
  }

  // Calculate credit estimate for UI
  const placesCount = extractedData?.places?.length || 0
  const creditEstimate = placesCount > 0 ? estimateCredits(placesCount, 'places', 'DEEP') : null
  const estimatedCredits = creditEstimate ? getExactCreditEstimate('DEEP', creditEstimate.bucket) : CREDIT_TIERS.DEEP.credits
  const isLargeDataset = creditEstimate?.bucket === 'LARGE'
  const isDatasetExceeded = creditEstimate?.bucket === 'EXCEEDED'
  
  // For FREE tier: check if AI report limit is reached
  const freeExtractionLimitReached = isFreeExtractionLimitReached(userPlan)
  const freeReportLimitReached = isFreeReportLimitReached(userPlan)
  
  const canGenerateReport = extractedData && 
    hasEnoughCredits(credits, 'DEEP', isLargeDataset) && 
    !isZeroCredits(credits) &&
    !freeReportLimitReached

  return (
    <div className="max-w-[980px] mx-auto space-y-8">
      {/* Header Section */}
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="mb-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
              Google Maps Intelligence
            </span>
          </div>
          <div className="flex items-center gap-3 mb-2">
            <Map className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Market Mapper</h1>
          </div>
          <p className="text-black text-lg">
            Map what exists in a market — across categories, brands, and neighborhoods.
          </p>
        </div>
        {/* Credits Card - Only show for STARTER/PRO users */}
        {userPlan && userPlan.tier !== 'FREE' && (
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg px-4 py-3 min-w-[180px]">
            <div className="text-blue-400 font-semibold text-lg">{credits} Credits</div>
            <div className="text-gray-400 text-xs mt-1">Updates after report generation</div>
          </div>
        )}
      </div>

      {/* Step 1: API Key - Only show if no saved key */}
      {!hasSavedKey && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              1
            </div>
            <h2 className="text-2xl font-semibold text-black">Connect your Google API key</h2>
          </div>

          <div className="ml-12 space-y-4">
            {/* Show input for new key */}
            <div className="space-y-3">
              <div className="space-y-2">
                <label htmlFor="apiKey" className="text-sm font-medium text-black">
                  Google API Key <span className="text-red-500">*</span>
                </label>
                <Input
                  id="apiKey"
                  type="password"
                  value={googleMapsApiKey}
                  onChange={(e) => {
                    setGoogleMapsApiKey(e.target.value)
                    setError(null)
                  }}
                  placeholder="Enter your Google API key"
                  className="bg-white text-black border-gray-300"
                />
                <p className="text-xs text-gray-600">
                  Used for Google Maps Intelligence. Stored securely for your account.
                </p>
              </div>
              
              {/* Checkbox to save key */}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="saveKey"
                  checked={saveKeyToAccount}
                  onChange={(e) => setSaveKeyToAccount(e.target.checked)}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <label htmlFor="saveKey" className="text-sm text-gray-700 cursor-pointer">
                  Save this key to my account
                </label>
              </div>
            </div>

            {/* Accordion: How to get your key */}
            <div className="border border-gray-300 rounded-lg">
              <button
                onClick={() => setShowApiKeyInstructions(!showApiKeyInstructions)}
                className="w-full flex items-center justify-between p-4 text-left hover:bg-gray-50 transition-colors"
              >
                <span className="text-sm font-medium text-black">How to get my key</span>
                {showApiKeyInstructions ? (
                  <ChevronUp className="w-4 h-4 text-gray-600" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-gray-600" />
                )}
              </button>
              {showApiKeyInstructions && (
                <div className="px-4 pb-4 space-y-3 text-sm text-gray-700 border-t border-gray-200">
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Open <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Google Cloud Console</a></li>
                    <li>Select your project</li>
                    <li>Go to <strong>APIs & Services → Credentials</strong></li>
                    <li>Create / copy an API key</li>
                    <li>Enable these APIs:
                      <ul className="list-disc list-inside ml-6 mt-1">
                        <li>Places API</li>
                      </ul>
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Inputs (or Step 1 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 1 : 2}
          </div>
          <h2 className="text-2xl font-semibold text-black">What to map</h2>
        </div>

        <div className="ml-12 space-y-4">
          {/* Query Input */}
          <div className="space-y-2">
            <label htmlFor="query" className="text-sm font-medium text-black">
              Query <span className="text-red-500">*</span>
            </label>
            <Input
              id="query"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setError(null)
              }}
              placeholder="e.g., biryani, dentist, Shah Ghouse, EV charging, Starbucks"
              className="bg-white text-black border-gray-300"
            />
            <p className="text-xs text-gray-600">
              What are you looking for? Can be a category, brand, or specific place name.
            </p>
          </div>

          {/* Geography Input */}
          <div className="space-y-2">
            <label htmlFor="geography" className="text-sm font-medium text-black">
              Geography <span className="text-red-500">*</span>
            </label>
            <Input
              id="geography"
              type="text"
              value={geography}
              onChange={(e) => {
                setGeography(e.target.value)
                setError(null)
              }}
              placeholder="Hyderabad, Jubilee Hills, https://maps.google.com/?q=..., or 17.3850,78.4867"
              className="bg-white text-black border-gray-300"
            />
            <p className="text-xs text-gray-600">
              Enter a location name, Google Maps link, or coordinates (lat,lng). We'll convert this to an area automatically (center + boundary).
            </p>
          </div>
        </div>
      </div>

      {/* Step 3: Coverage (or Step 2 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 2 : 3}
          </div>
          <h2 className="text-2xl font-semibold text-black">Coverage</h2>
        </div>

        <div className="ml-12 space-y-4">
          {/* Coverage Mode Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-black">Coverage mode</label>
            <div className="flex gap-2 p-1 bg-gray-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setCoverageMode('quick')}
                className={cn(
                  "px-4 py-2 rounded-md text-sm font-medium transition-colors",
                  coverageMode === 'quick'
                    ? "bg-white text-black shadow-sm"
                    : "text-gray-600 hover:text-black"
                )}
              >
                Quick (≤60 places)
              </button>
              <button
                type="button"
                onClick={() => setCoverageMode('full')}
                className={cn(
                  "px-4 py-2 rounded-md text-sm font-medium transition-colors",
                  coverageMode === 'full'
                    ? "bg-white text-black shadow-sm"
                    : "text-gray-600 hover:text-black"
                )}
              >
                Full scan (&gt;60 places)
              </button>
            </div>
          </div>

          {/* Quick Mode Info */}
          {coverageMode === 'quick' && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <p className="text-sm text-blue-900 font-medium mb-2">Fast preview. One search point. Best for directional insights.</p>
              <p className="text-xs text-blue-800">Estimated API calls: ~1–3</p>
            </div>
          )}

          {/* Full Scan Mode Controls */}
          {coverageMode === 'full' && (
            <div className="space-y-4 bg-gray-50 border border-gray-200 rounded-lg p-4">
              {/* Coverage Size - This determines how many grid points to scan */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Coverage area size</label>
                <p className="text-xs text-gray-600 mb-2">
                  Determines how many grid points we scan (more points = more places found, more API calls)
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {(['small', 'medium', 'large', 'city-wide'] as CoverageSize[]).map((size) => {
                    const sizeApiCalls = {
                      'small': 5,
                      'medium': 15,
                      'large': 30,
                      'city-wide': 50
                    }[size]
                    const sizeEstimate = sizeApiCalls * 20 // ~20 places per API call
                    
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          setCoverageSize(size)
                          // Auto-adjust max results to match coverage size estimate (but keep within slider range)
                          const suggestedMax = Math.min(500, Math.max(120, sizeEstimate))
                          setMaxResults(suggestedMax)
                        }}
                        className={cn(
                          "px-3 py-2 rounded-md text-sm font-medium transition-colors text-left",
                          coverageSize === size
                            ? "bg-blue-500 text-white"
                            : "bg-white text-gray-700 border border-gray-300 hover:border-blue-500"
                        )}
                      >
                        <div>
                          <div className="font-semibold">
                            {size === 'small' && 'Small (2–3 km)'}
                            {size === 'medium' && 'Medium (5–7 km)'}
                            {size === 'large' && 'Large (10–15 km)'}
                            {size === 'city-wide' && 'City-wide (auto)'}
                          </div>
                          <div className={cn(
                            "text-xs mt-0.5",
                            coverageSize === size ? "text-blue-100" : "text-gray-500"
                          )}>
                            ~{sizeApiCalls} API calls, ~{sizeEstimate} places
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Max Results Slider - This caps the total places collected */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">
                  Max results cap: {maxResults}
                </label>
                <p className="text-xs text-gray-600 mb-2">
                  Maximum number of places to collect (even if more are found). Adjust if you want more or fewer results.
                </p>
                <input
                  type="range"
                  min="120"
                  max="500"
                  step="10"
                  value={maxResults}
                  onChange={(e) => setMaxResults(parseInt(e.target.value, 10))}
                  className="w-full accent-blue-600"
                />
                <div className="flex justify-between text-xs text-gray-500">
                  <span>120</span>
                  <span>500</span>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <p className="text-sm text-blue-900 font-medium mb-1">How it works:</p>
                <ul className="text-xs text-blue-800 space-y-1 list-disc list-inside">
                  <li><strong>Coverage area size</strong> determines how many grid points we scan (more points = more coverage)</li>
                  <li><strong>Max results cap</strong> limits how many places we collect (even if more are found)</li>
                  <li>Estimated: ~{getApiCallEstimate()} API calls will scan the area, finding up to {getPlacesEstimate()} places</li>
                </ul>
              </div>
            </div>
          )}

          {/* Live Estimate */}
          {(query.trim() && geography.trim()) && (
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-gray-900">
                  Estimated API calls: ~{getApiCallEstimate()}
                </p>
                <p className="text-sm font-medium text-gray-900">
                  Estimated places: up to {getPlacesEstimate()} (deduped)
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Step 4: Extract (or Step 3 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 3 : 4}
          </div>
          <h2 className="text-2xl font-semibold text-black">Extract Places</h2>
        </div>

        <div className="ml-12 space-y-4">
          {error && (
            <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">
              {error}
            </div>
          )}

          {(() => {
            const hasApiKey = hasSavedKey || googleMapsApiKey.trim()
            const isDisabled = isExtracting || 
              isSavingKey ||
              !token || 
              !hasApiKey || 
              !query.trim() || 
              !geography.trim()
            
            const reasons = []
            if (!token) reasons.push('Missing access token')
            if (!hasApiKey) reasons.push('Missing Google API key')
            if (!query.trim()) reasons.push('Missing query')
            if (!geography.trim()) reasons.push('Missing geography')
            if (isExtracting) reasons.push('Currently extracting')
            if (isSavingKey) reasons.push('Saving API key...')
            
            if (freeExtractionLimitReached) {
              reasons.push('Extraction limit reached')
            }
            
            return (
              <>
                <div className="flex flex-col gap-2">
                  <Button
                    onClick={handleExtract}
                    disabled={isDisabled || freeExtractionLimitReached}
                    className="bg-red-500 hover:bg-red-600 text-white px-6 py-6 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingKey ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Saving API key...
                      </>
                    ) : isExtracting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Extracting...
                      </>
                    ) : (
                      <>
                        <Rocket className="w-4 h-4 mr-2" />
                        Extract Places for free
                      </>
                    )}
                  </Button>
                  <UsageIndicator limitKey="raw_extractions" label="Extractions" />
                  {userPlan?.tier === 'FREE' && (
                    <UsageIndicator limitKey="ai_quick_reports" label="AI Reports" />
                  )}
                </div>
                {isDisabled && !isExtracting && (
                  <p className="text-xs text-gray-500 mt-2">
                    Button disabled: {reasons.join(', ')}
                  </p>
                )}
              </>
            )
          })()}
        </div>
      </div>

      {/* Report Preview */}
      {extractedData && previewJson && (
        <ReportPreview
          extractedCount={extractedData.places?.length || extractedData.stats?.results_total || extractedData.total_places || 0}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadCSV}
          onGenerateReport={confirmGenerateReport}
          error={error}
          onDownloadPDF={() => {
            if (reportHtml) {
              const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8;' })
              const link = document.createElement('a')
              const url = URL.createObjectURL(blob)
              link.setAttribute('href', url)
              link.setAttribute('download', `market_mapper_report_${query.replace(/[^a-z0-9]/gi, '_')}.html`)
              link.style.visibility = 'hidden'
              document.body.appendChild(link)
              link.click()
              document.body.removeChild(link)
            }
          }}
          credits={credits}
          estimatedCredits={(() => {
            const placesCount = extractedData.places?.length || extractedData.stats?.results_total || extractedData.total_places || 0
            const creditEstimate = placesCount > 0 ? estimateCredits(placesCount, 'places', 'DEEP') : null
            return creditEstimate ? getExactCreditEstimate('DEEP', creditEstimate.bucket) : CREDIT_TIERS.DEEP.credits
          })()}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport && !isZeroCredits(credits) && !freeReportLimitReached}
          toolConfig={marketMapperConfig}
        />
      )}

      {/* Step 5: Output Options (or Step 4 if API key is saved, only shown after extraction) - OLD, REPLACED BY ReportPreview */}
      {false && extractedData && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                {hasSavedKey ? 4 : 5}
              </div>
              <h2 className="text-2xl font-semibold text-black">Output Options</h2>
            </div>
          </div>

          <div className="ml-12">
            {error && (
              <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm mb-4">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Download Raw CSV Card */}
              <div className="bg-gray-100 border border-gray-300 rounded-lg p-6">
                <h3 className="font-semibold text-lg text-black mb-2">Download Raw CSV</h3>
                <p className="text-sm text-gray-700 mb-4">
                  Download extracted places data as CSV for your own analysis.
                </p>
                <Button
                  onClick={handleDownloadCSV}
                  className="w-full bg-green-500 hover:bg-green-600 text-white"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download CSV
                </Button>
                <div className="mt-2 text-xs text-gray-600">
                  FREE - {extractedData.csv_data?.length || extractedData.places?.length || 0} places
                </div>
              </div>

              {/* Generate Report Card */}
              <div className="bg-gray-100 border border-gray-300 rounded-lg p-6">
                <h3 className="font-semibold text-lg text-black mb-2">Market Presence Report</h3>
                <p className="text-sm text-gray-700 mb-4">
                  Generate AI-powered market analysis with heat maps, clusters, and insights.
                </p>
                {!reportHtml ? (
                  <>
                    <Button
                      onClick={confirmGenerateReport}
                      disabled={!canGenerateReport || isGenerating || !extractedData || isZeroCredits(credits)}
                      className="w-full bg-red-500 hover:bg-red-600 text-white disabled:opacity-50"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Generating...
                        </>
                      ) : (
                        <>
                          <Rocket className="w-4 h-4 mr-2" />
                          Generate Report
                        </>
                      )}
                    </Button>
                    {/* Exact credits display */}
                    {extractedData && placesCount > 0 && (
                      <div className="mt-2 text-xs text-gray-600">
                        {isDatasetExceeded ? (
                          <>This report will use {CREDIT_TIERS.DEEP.credits + 10} credits (random 2,000 place sample)</>
                        ) : (
                          <>
                            This report will use {estimatedCredits} credits
                            {isLargeDataset && (
                              <span className="text-amber-600 ml-1">(+10 for large dataset)</span>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {/* Large dataset warning */}
                    {isLargeDataset && extractedData && placesCount > 0 && (
                      <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                        <div className="font-medium mb-1">⚠️ Large dataset detected ({placesCount.toLocaleString()} places)</div>
                        <div>This will cost 10 extra credits. Total: {estimatedCredits} credits</div>
                      </div>
                    )}
                    {/* Dataset exceeded warning */}
                    {isDatasetExceeded && extractedData && placesCount > 0 && (
                      <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                        <div className="font-medium mb-1">⚠️ Dataset too large ({placesCount.toLocaleString()} places)</div>
                        <div>Report will use a random sample of 2,000 places. Use CSV download to analyze all {placesCount.toLocaleString()} places.</div>
                      </div>
                    )}
                    {getLowCreditWarning(credits, 'DEEP') && extractedData && (
                      <div className={cn(
                        "mt-2 text-xs",
                        credits === 0 || (estimatedCredits !== null && credits < estimatedCredits)
                          ? "text-red-600"
                          : "text-yellow-600"
                      )}>
                        {getLowCreditWarning(credits, 'DEEP')}
                      </div>
                    )}
                    {isZeroCredits(credits) && (
                      <Button
                        onClick={() => window.open('https://example.com/add-credits', '_blank')}
                        className="w-full mt-2 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1"
                      >
                        Add credits
                      </Button>
                    )}
                    {isLowCredits(credits) && !isZeroCredits(credits) && hasEnoughCredits(credits, 'DEEP', isLargeDataset) && (
                      <Button
                        onClick={() => window.open('https://example.com/add-credits', '_blank')}
                        className="w-full mt-2 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1"
                      >
                        Add credits
                      </Button>
                    )}
                    {/* Credits Used - only after generation */}
                    {creditBreakdown && reportHtml && (
                      <div className="mt-3 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded p-2">
                        <div className="font-medium text-gray-700 mb-1">Credits Used:</div>
                        <div>{formatCreditsUsed(
                          creditBreakdown.base_credits,
                          creditBreakdown.data_size_bucket,
                          creditBreakdown.credits_used,
                          creditBreakdown.report_type
                        )}</div>
                      </div>
                    )}
                  </>
                ) : (
                  <Button
                    onClick={handleDownloadReport}
                    className="w-full bg-green-500 hover:bg-green-600 text-white"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Report
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Output: After Extraction */}
      {extractedData && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 mb-1">Places Found</p>
              <p className="text-2xl font-bold text-black">
                {extractedData.places?.length || 
                 extractedData.stats?.results_total || 
                 extractedData.total_places || 
                 0}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 mb-1">Unique Places</p>
              <p className="text-2xl font-bold text-black">
                {extractedData.places?.length || 
                 extractedData.stats?.results_after_brand_filter || 
                 extractedData.stats?.results_total || 
                 extractedData.after_brand_filter || 
                 0}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 mb-1">API Calls Used</p>
              <p className="text-2xl font-bold text-black">
                {extractedData.stats?.api_calls_used !== undefined && extractedData.stats?.api_calls_used !== null
                  ? extractedData.stats.api_calls_used
                  : extractedData.stats?.api_calls_estimate !== undefined && extractedData.stats?.api_calls_estimate !== null
                  ? extractedData.stats.api_calls_estimate
                  : extractedData.api_calls_estimate !== undefined && extractedData.api_calls_estimate !== null
                  ? extractedData.api_calls_estimate
                  : 'N/A'}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 mb-1">Coverage Mode</p>
              <p className="text-2xl font-bold text-black capitalize">{coverageMode === 'quick' ? 'Quick' : 'Full Scan'}</p>
            </div>
          </div>

          {/* Step 6: Map View (only shown after extraction) */}
          {extractedData.places && extractedData.places.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                  6
                </div>
                <h2 className="text-2xl font-semibold text-black">Map View</h2>
              </div>

              <div className="ml-12 space-y-4">
            {/* Map View Tabs */}
            <div className="border-b border-gray-200">
              <nav className="flex space-x-8" aria-label="Map View Tabs">
                <button
                  type="button"
                  onClick={() => setMapView('places')}
                  className={cn(
                    "py-4 px-1 border-b-2 font-medium text-sm transition-colors",
                    mapView === 'places'
                      ? "border-blue-500 text-blue-600"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                  )}
                >
                  Places
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hasHeatData = extractedData.computed?.heat?.supply?.length || extractedData.computed?.heat?.attention?.length
                    if (hasHeatData) {
                      setMapView('heat')
                      setError(null)
                    } else {
                      setError('Heat map data not available. Please generate a report first.')
                    }
                  }}
                  className={cn(
                    "py-4 px-1 border-b-2 font-medium text-sm transition-colors",
                    mapView === 'heat'
                      ? "border-blue-500 text-blue-600"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300",
                    !extractedData.computed?.heat && "opacity-50 cursor-not-allowed"
                  )}
                  disabled={!extractedData.computed?.heat}
                >
                  Heat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hasWhiteSpace = extractedData.computed?.white_space?.length
                    if (hasWhiteSpace) {
                      setMapView('white_space')
                      setError(null)
                    } else {
                      setError('White space data not available. Please generate a report first.')
                    }
                  }}
                  className={cn(
                    "py-4 px-1 border-b-2 font-medium text-sm transition-colors",
                    mapView === 'white_space'
                      ? "border-blue-500 text-blue-600"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300",
                    !extractedData.computed?.white_space?.length && "opacity-50 cursor-not-allowed"
                  )}
                  disabled={!extractedData.computed?.white_space?.length}
                >
                  White Space
                </button>
              </nav>
            </div>

            {/* Heat Mode Toggle (only shown when Heat tab is active) */}
            {mapView === 'heat' && extractedData.computed?.heat && (
              <div className="flex items-center gap-4">
                <span className="text-sm font-medium text-gray-700">Heat Mode:</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setHeatMode('supply')}
                    className={cn(
                      "px-4 py-2 rounded-md text-sm font-medium border transition-colors",
                      heatMode === 'supply'
                        ? "bg-blue-50 border-blue-500 text-blue-600"
                        : "bg-white border-gray-300 text-gray-700 hover:border-gray-400"
                    )}
                  >
                    Supply Density
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeatMode('attention')}
                    className={cn(
                      "px-4 py-2 rounded-md text-sm font-medium border transition-colors",
                      heatMode === 'attention'
                        ? "bg-blue-50 border-blue-500 text-blue-600"
                        : "bg-white border-gray-300 text-gray-700 hover:border-gray-400"
                    )}
                  >
                    Attention / Demand
                  </button>
                </div>
                <span className="text-xs text-gray-500">
                  {heatMode === 'supply' 
                    ? 'Supply heat = number of places'
                    : 'Attention heat = where review volume clusters'}
                </span>
              </div>
            )}
              
              <div className="border border-gray-200 rounded-lg overflow-hidden" style={{ height: '500px' }}>
                {(() => {
                  // Calculate center from places
                  let mapCenter = { lat: 17.3850, lng: 78.4867 } // Default
                  
                  if (extractedData.places && extractedData.places.length > 0) {
                    // Try to get center from first place
                    const firstPlace = extractedData.places[0]
                    if (firstPlace.lat && firstPlace.lng) {
                      mapCenter = { lat: firstPlace.lat, lng: firstPlace.lng }
                    } else if (firstPlace.location?.lat && firstPlace.location?.lng) {
                      mapCenter = { lat: firstPlace.location.lat, lng: firstPlace.location.lng }
                    } else if (firstPlace.geometry?.location) {
                      mapCenter = {
                        lat: typeof firstPlace.geometry.location.lat === 'function' 
                          ? firstPlace.geometry.location.lat() 
                          : firstPlace.geometry.location.lat,
                        lng: typeof firstPlace.geometry.location.lng === 'function'
                          ? firstPlace.geometry.location.lng()
                          : firstPlace.geometry.location.lng
                      }
                    } else {
                      // Calculate average center from all places
                      const validPlaces = extractedData.places.filter((p: any) => 
                        (p.lat && p.lng) || (p.location?.lat && p.location?.lng)
                      )
                      if (validPlaces.length > 0) {
                        const sum = validPlaces.reduce((acc: any, p: any) => {
                          const lat = p.lat || p.location?.lat
                          const lng = p.lng || p.location?.lng
                          return { lat: acc.lat + lat, lng: acc.lng + lng }
                        }, { lat: 0, lng: 0 })
                        mapCenter = {
                          lat: sum.lat / validPlaces.length,
                          lng: sum.lng / validPlaces.length
                        }
                      }
                    }
                  }
                  
                  console.log('🗺️ [Market Mapper] Map center calculated:', mapCenter)
                  
                  // Use full key for script if saved, otherwise use user-entered key
                  const apiKeyForMap = hasSavedKey ? fullApiKeyForScript : googleMapsApiKey
                  
                  return (
                    <GoogleMapsAnalytics
                      places={extractedData.places || []}
                      computed={extractedData.computed}
                      mapView={mapView}
                      heatMode={heatMode}
                      apiKey={apiKeyForMap}
                      panToCoords={panToCoords}
                      onPanToLocation={handlePanToLocation}
                      center={mapCenter}
                      radius={5000}
                    />
                  )
                })()}
              </div>
              </div>
            </div>
          )}

          {/* Table Preview */}
          {extractedData.csv_data && extractedData.csv_data.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-semibold text-black">Places Preview</h3>
              </div>
              
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        {Object.keys(extractedData.csv_data[0]).slice(0, 6).map((key) => (
                          <th key={key} className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">
                            {key.replace(/_/g, ' ')}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {extractedData.csv_data.slice(0, 10).map((row: any, idx: number) => (
                        <tr key={idx} className="hover:bg-gray-50">
                          {Object.keys(extractedData.csv_data[0]).slice(0, 6).map((key) => (
                            <td key={key} className="px-4 py-3 text-gray-900">
                              {key === 'Google_Maps_URL' && row[key] ? (
                                <a 
                                  href={row[key]} 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:underline flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  View
                                </a>
                              ) : (
                                String(row[key] || '')
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {extractedData.csv_data.length > 10 && (
                  <div className="px-4 py-3 bg-gray-50 text-xs text-gray-600 text-center">
                    Showing first 10 of {extractedData.csv_data.length} places
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
