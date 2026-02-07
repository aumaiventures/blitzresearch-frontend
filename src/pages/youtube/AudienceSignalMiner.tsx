import { useState, useEffect } from 'react'
import { MessageSquare, Download, Rocket, Loader2, Eye, EyeOff, Video, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlDocument } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { 
  extractAudienceSignalMinerData,
  generateAudienceSignalMinerReport,
  verifyToken,
  getYouTubeApiKey,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  hasGoogleApiKey,
  type YouTubeVideo,
  type YouTubeComment,
  type AudienceSignalMinerExtractResponse,
  type AudienceSignalMinerReportResponse
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit } from '@/lib/tiers'
import { getUserFriendlyError } from '@/lib/errorHandling'
import { generateAudienceSignalMinerPreview } from '@/lib/previewUtils'
import { audienceSignalMinerConfig } from '@/lib/reportPreviewConfigs'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface AudienceSignalMinerProps {
  navigationContext?: NavigationContext | null
}

type Mode = 'topic' | 'video'

export function AudienceSignalMiner({ navigationContext }: AudienceSignalMinerProps = {}) {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [mode, setMode] = useState<Mode>('topic')
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  
  // Google API Key
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>('')
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true)
  const [fullApiKeyForUse, setFullApiKeyForUse] = useState<string>('')
  
  // Inputs - Topic mode
  const [topic, setTopic] = useState('')
  const [timeframe, setTimeframe] = useState('30')
  const [region, setRegion] = useState('US')
  const [commentVolume, setCommentVolume] = useState('500')
  
  // Inputs - Video mode
  const [videoUrl, setVideoUrl] = useState('')
  
  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      if (prefillData.topic) setTopic(prefillData.topic)
      if (prefillData.video_url) setVideoUrl(prefillData.video_url)
      if (prefillData.mode === 'topic' || prefillData.mode === 'video') {
        setMode(prefillData.mode)
      }
    }
  }, [navigationContext])
  
  // Extracted data
  const [extractedVideos, setExtractedVideos] = useState<YouTubeVideo[]>([])
  const [extractedComments, setExtractedComments] = useState<YouTubeComment[]>([])
  const [extractionStats, setExtractionStats] = useState<{
    videos_scanned?: number
    comment_count: number
    mode: Mode
    topic?: string
    video_title?: string
  } | null>(null)
  
  // Report state
  const [reportStatus, setReportStatus] = useState<'extracted' | 'preview' | 'full'>('extracted')
  const [previewJson, setPreviewJson] = useState<any>(null)
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [creditBreakdown, setCreditBreakdown] = useState<{
    credits_used?: number
  } | null>(null)

  // Fetch full API key when saved key exists
  useEffect(() => {
    const fetchFullKey = async () => {
      if (hasSavedKey && token && !fullApiKeyForUse) {
        try {
          let response
          try {
            response = await getYouTubeApiKey(token)
          } catch {
            const { getGoogleMapsApiKey } = await import('@/lib/api')
            response = await getGoogleMapsApiKey(token)
          }
          if (response.api_key) {
            setFullApiKeyForUse(response.api_key)
          }
        } catch (err) {
          console.error('Failed to fetch full API key:', err)
        }
      }
    }
    fetchFullKey()
  }, [hasSavedKey, token, fullApiKeyForUse])

  // Refresh credits on load
  useEffect(() => {
    if (token) {
      verifyToken(token)
        .then((response) => {
          setCredits(response.credits_remaining)
        })
        .catch(() => {})
    }
  }, [token, setCredits])

  const handleExtract = async () => {
    console.log('🔍 [Audience Signal Miner] handleExtract called', {
      token: !!token,
      hasSavedKey,
      fullApiKeyForUse: !!fullApiKeyForUse,
      youtubeApiKey: youtubeApiKey.trim().substring(0, 10) + '...',
      mode,
      topic: topic.trim().substring(0, 20),
      videoUrl: videoUrl.trim().substring(0, 30),
    })

    if (!token) {
      const msg = 'Please log in first'
      console.error('❌ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }

    // Wait for API key if we have a saved key but it's not loaded yet
    if (hasSavedKey && !fullApiKeyForUse) {
      const msg = 'Loading API key... Please wait a moment and try again.'
      console.warn('⏳ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }

    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    
    if (!apiKeyToUse) {
      const msg = 'Please enter your Google API key'
      console.error('❌ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }

    // Validate inputs based on mode
    if (mode === 'topic' && !topic.trim()) {
      const msg = 'Enter a topic to continue.'
      console.error('❌ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }
    if (mode === 'video' && !videoUrl.trim()) {
      const msg = 'Paste a YouTube video link to continue.'
      console.error('❌ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }

    // Check FREE tier limits
    if (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) {
      const msg = 'You have reached your free extraction limit. Upgrade to continue.'
      console.error('❌ [Audience Signal Miner]', msg)
      setError(msg)
      return
    }

    console.log('✅ [Audience Signal Miner] Starting extraction...')
    setIsExtracting(true)
    setError(null)
    // Don't set reportStatus to 'extracted' here - keep it as is or set to null
    // This prevents hiding the preview section during extraction
    setExtractedVideos([])
    setExtractedComments([])
    setExtractionStats(null)
    setPreviewJson(null)
    setReportHtml(null)
    setCreditBreakdown(null)

    try {
      // Save API key if user wants to
      if (!hasSavedKey && saveKeyToAccount && apiKeyToUse) {
        try {
          await saveGoogleMapsApiKey(token, apiKeyToUse)
          await saveYouTubeApiKey(token, apiKeyToUse)
          await refreshApiKeyStatus()
        } catch (err) {
          console.warn('Failed to save API key:', err)
        }
      }

      const extractPayload: any = {
        token,
        api_key: apiKeyToUse,
        mode,
      }

      if (mode === 'topic') {
        extractPayload.topic = topic.trim()
        extractPayload.timeframe = parseInt(timeframe, 10)
        extractPayload.region = region
        extractPayload.comment_volume = parseInt(commentVolume, 10)
      } else {
        extractPayload.video_url = videoUrl.trim()
        extractPayload.comment_volume = parseInt(commentVolume, 10)
      }

      console.log('📡 [Audience Signal Miner] Calling API with payload:', {
        mode: extractPayload.mode,
        topic: extractPayload.topic?.substring(0, 30),
        video_url: extractPayload.video_url?.substring(0, 50),
        has_api_key: !!extractPayload.api_key,
      })

      const response: AudienceSignalMinerExtractResponse = await extractAudienceSignalMinerData(extractPayload)
      
      console.log('✅ [Audience Signal Miner] Extraction successful!', {
        videos_count: response.videos?.length || 0,
        comments_count: response.comments?.length || 0,
        stats: response.stats,
        response_keys: Object.keys(response),
      })
      
      setExtractedVideos(response.videos || [])
      setExtractedComments(response.comments || [])
      
      // Create stats object if backend didn't provide it
      const stats = response.stats || {
        videos_scanned: response.videos?.length || 0,
        comment_count: response.comments?.length || 0,
        mode: mode,
        ...(mode === 'topic' ? { topic: topic.trim() } : {}),
        ...(mode === 'video' ? { video_title: response.videos?.[0]?.title || 'N/A' } : {}),
      }
      
      console.log('✅ [Audience Signal Miner] Stats object:', stats)
      setExtractionStats(stats)
      
      // Generate exciting preview JSON using preview utility
      const preview = generateAudienceSignalMinerPreview(
        response.comments || [],
        response.videos || []
      )
      setPreviewJson(preview)
      setReportStatus('preview')
      console.log('✅ [Audience Signal Miner] Preview generated, status set to preview', {
        reportStatus: 'preview',
        extractionStats: response.stats,
        previewJson: preview,
      })
    } catch (err: any) {
      console.error('❌ [Audience Signal Miner] Extraction error:', err)
      const friendlyError = getUserFriendlyError(err, userPlan?.tier)
      const errorMsg = friendlyError.message || 'Failed to extract data. Please try again.'
      console.error('❌ [Audience Signal Miner] Error message:', errorMsg)
      setError(errorMsg)
    } finally {
      console.log('🏁 [Audience Signal Miner] Extraction finished, setting isExtracting to false')
      setIsExtracting(false)
    }
  }

  const handleGenerateReport = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    if (!apiKeyToUse) {
      setError('Please enter your Google API key')
      return
    }

    if (!extractionStats) {
      setError('Please extract data first')
      return
    }

    // Check FREE tier limits
    if (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'ai_quick_reports')) {
      setError('You have reached your free AI report limit. Upgrade to continue.')
      return
    }

    setIsGenerating(true)
    setError(null)

    try {
      const reportPayload: any = {
        token,
        api_key: apiKeyToUse,
        mode,
        videos: extractedVideos,
        comments: extractedComments,
      }

      if (mode === 'topic') {
        reportPayload.topic = topic.trim()
        reportPayload.timeframe = parseInt(timeframe, 10)
        reportPayload.region = region
        reportPayload.comment_volume = parseInt(commentVolume, 10)
      } else {
        reportPayload.video_url = videoUrl.trim()
        reportPayload.comment_volume = parseInt(commentVolume, 10)
      }

      const response: AudienceSignalMinerReportResponse = await generateAudienceSignalMinerReport(reportPayload)
      
      // Update credits only if credits_remaining is provided
      if (typeof response.credits_remaining === 'number') {
        setCredits(response.credits_remaining)
      }
      setCreditBreakdown({
        credits_used: response.credits_used,
      })

      // Convert markdown to HTML
      const html = markdownToHtmlDocument(
        response.report,
        'Audience Signal Miner Report',
        {
          badgeTitle: '💬 AUDIENCE SIGNAL MINER REPORT',
          rows: [
            { label: 'Mode', value: mode === 'topic' ? 'By Topic' : 'By Video' },
            { label: mode === 'topic' ? 'Topic' : 'Video', value: mode === 'topic' ? topic : extractionStats.video_title || 'N/A' },
            { label: 'Comments Analyzed', value: String(response.stats.comments_analyzed) },
          ],
        }
      )
      
      setReportHtml(html)
      setReportStatus('full')
    } catch (err: any) {
      console.error('Report generation error:', err)
      const friendlyError = getUserFriendlyError(err, userPlan?.tier)
      setError(friendlyError.message || 'Failed to generate report. Please try again.')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleDownloadCommentsCSV = () => {
    if (extractedComments.length === 0) {
      setError('No comments to download')
      return
    }

    console.log('📥 [Audience Signal Miner] Downloading comments CSV:', {
      commentsCount: extractedComments.length,
      firstComment: extractedComments[0],
      commentKeys: extractedComments[0] ? Object.keys(extractedComments[0]) : [],
    })

    // Try multiple possible field names
    const getCommentText = (c: any) => c?.Comment_Text || c?.comment_text || c?.text || c?.Text || ''
    const getLikes = (c: any) => c?.Likes || c?.likes || c?.like_count || 0
    const getVideoTitle = (c: any) => c?.Video_Title || c?.video_title || c?.Video_Title || ''
    const getVideoUrl = (c: any) => c?.Video_URL || c?.video_url || c?.Video_URL || c?.Video_ID || ''

    const headers = ['Comment Text', 'Likes', 'Video Title', 'Video URL']
    const rows = extractedComments.map(c => [
      getCommentText(c),
      String(getLikes(c)),
      getVideoTitle(c),
      getVideoUrl(c),
    ]).filter(row => row[0]) // Only include rows with comment text

    if (rows.length === 0) {
      setError('No valid comments to download')
      return
    }

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `audience-signal-miner-comments-${mode}-${Date.now()}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleDownloadVideosCSV = () => {
    if (extractedVideos.length === 0) {
      setError('No videos to download')
      return
    }

    console.log('📥 [Audience Signal Miner] Downloading videos CSV:', {
      videosCount: extractedVideos.length,
      firstVideo: extractedVideos[0],
      videoKeys: extractedVideos[0] ? Object.keys(extractedVideos[0]) : [],
    })

    // Try multiple possible field names
    const getTitle = (v: any) => v?.Video_Title || v?.video_title || v?.title || v?.Title || ''
    const getChannel = (v: any) => v?.Channel_Name || v?.channel_name || v?.channel || v?.Channel || ''
    const getViews = (v: any) => v?.Views || v?.views || v?.view_count || 0
    const getLikes = (v: any) => v?.Likes || v?.likes || v?.like_count || 0
    const getPublishedDate = (v: any) => v?.Published_Date || v?.published_date || v?.Published || ''
    const getVideoUrl = (v: any) => v?.Video_URL || v?.video_url || v?.Video_URL || v?.Video_ID || ''

    const headers = ['Video Title', 'Channel', 'Views', 'Likes', 'Published Date', 'Video URL']
    const rows = extractedVideos.map(v => [
      getTitle(v),
      getChannel(v),
      String(getViews(v)),
      String(getLikes(v)),
      getPublishedDate(v),
      getVideoUrl(v),
    ]).filter(row => row[0]) // Only include rows with video title

    if (rows.length === 0) {
      setError('No valid videos to download')
      return
    }

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `audience-signal-miner-videos-${mode}-${Date.now()}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const canGenerateReport = () => {
    if (!extractionStats) return false
    if (isGenerating) return false
    if (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'ai_quick_reports')) return false
    return true
  }

  const estimatedCredits = 10

  // Use imported config from reportPreviewConfigs

  const chips = ['Product Managers', 'UX Research', 'Feature Planning', 'User Feedback', 'Pain Points']

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex items-start justify-between">
        <div className="flex-1">
          {/* Breadcrumb Pill */}
          <div className="mb-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
              YouTube Intelligence
            </span>
          </div>

          {/* Page Title */}
          <div className="flex items-center gap-3 mb-2">
            <MessageSquare className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Audience Signal Miner</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            What do viewers want / complain about?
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

      {/* Step 1: Tool Description */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            1
          </div>
          <h2 className="text-2xl font-semibold text-black">What this tool does</h2>
        </div>

        <div className="ml-12">
          <p className="text-black mb-4">
            Scrapes YouTube comments to identify recurring user complaints and pain points. Analyzes complaint patterns to surface actionable product opportunities and feature requests.
          </p>

          {/* Chips */}
          <div className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <span
                key={chip}
                className="px-3 py-1.5 rounded-full text-sm font-medium bg-gray-200 text-gray-700"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Step 2: YouTube API Key - Only show if no saved key */}
      {!hasSavedKey && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              2
            </div>
            <h2 className="text-2xl font-semibold text-black">Google API Key</h2>
          </div>

          <div className="ml-12 space-y-4">
            <div className="space-y-3">
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Google API Key <span className="text-red-500">*</span></label>
                <div className="flex-1 relative">
                  <Input
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="Enter your Google API key"
                    value={youtubeApiKey}
                    onChange={(e) => {
                      setYoutubeApiKey(e.target.value)
                      setError(null)
                    }}
                    className="bg-white text-black border-gray-300 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-gray-600">
                  Used for YouTube Intelligence. Stored securely for your account.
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
                <span className="text-sm font-medium text-black">How to get a free API key</span>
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
                    <li>Select your project (or create a new one)</li>
                    <li>Go to <strong>APIs & Services → Credentials</strong></li>
                    <li>Click <strong>Create Credentials → API Key</strong></li>
                    <li>Enable the <strong>YouTube Data API v3</strong>:
                      <ul className="list-disc list-inside ml-6 mt-1">
                        <li>Go to <strong>APIs & Services → Library</strong></li>
                        <li>Search for "YouTube Data API v3"</li>
                        <li>Click <strong>Enable</strong></li>
                      </ul>
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Mode Selection */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 2 : 3}
          </div>
          <h2 className="text-2xl font-semibold text-black">Mode Selection</h2>
        </div>

        <div className="ml-12">
          <p className="text-black mb-4">Choose how you want to mine audience signals.</p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* By Topic Mode */}
            <button
              type="button"
              onClick={() => setMode('topic')}
              className={cn(
                "relative p-5 rounded-lg text-left transition-all",
                mode === 'topic'
                  ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                  : "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
              )}
            >
              {mode === 'topic' && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
              )}
              
              <div className="mt-6 space-y-2">
                <h3 className={cn(
                  "font-semibold text-lg",
                  mode === 'topic' ? "text-black font-bold" : "text-black"
                )}>
                  By Topic
                </h3>
                <p className={cn(
                  "text-sm leading-relaxed",
                  mode === 'topic' ? "text-gray-900" : "text-gray-700"
                )}>
                  See what viewers want and complain about in a space.
                </p>
              </div>
            </button>

            {/* By Video Mode */}
            <button
              type="button"
              onClick={() => setMode('video')}
              className={cn(
                "relative p-5 rounded-lg text-left transition-all",
                mode === 'video'
                  ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                  : "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
              )}
            >
              {mode === 'video' && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
              )}
              
              <div className="mt-6 space-y-2">
                <h3 className={cn(
                  "font-semibold text-lg",
                  mode === 'video' ? "text-black font-bold" : "text-black"
                )}>
                  By Video
                </h3>
                <p className={cn(
                  "text-sm leading-relaxed",
                  mode === 'video' ? "text-gray-900" : "text-gray-700"
                )}>
                  Deep dive one video's comment signals.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Step 4: Input Form */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 3 : 4}
          </div>
          <h2 className="text-2xl font-semibold text-black">Input Form</h2>
        </div>

        <div className="ml-12 space-y-4">
          {/* Mode indicator */}
          <div className="flex justify-end">
            <span className="px-3 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
              Mode: {mode === 'topic' ? 'By Topic' : 'By Video'}
            </span>
          </div>

          {mode === 'topic' ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Topic */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Product / Topic *</label>
                <Input
                  type="text"
                  placeholder="e.g., Notion, ChatGPT, iPhone"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="bg-white text-black border-gray-300"
                />
              </div>

              {/* Timeframe */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Timeframe (days)</label>
                <select
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                  <option value="180">Last 180 days</option>
                  <option value="365">Last 365 days</option>
                </select>
              </div>

              {/* Region */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Region</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="US">United States</option>
                  <option value="GB">United Kingdom</option>
                  <option value="CA">Canada</option>
                  <option value="AU">Australia</option>
                  <option value="IN">India</option>
                  <option value="DE">Germany</option>
                  <option value="FR">France</option>
                  <option value="JP">Japan</option>
                  <option value="BR">Brazil</option>
                  <option value="MX">Mexico</option>
                </select>
              </div>

              {/* Comment Volume */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Comment Volume</label>
                <select
                  value={commentVolume}
                  onChange={(e) => setCommentVolume(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="500">500 comments</option>
                  <option value="1000">1000 comments</option>
                  <option value="2000">2000 comments</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Video URL */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">YouTube Video URL *</label>
                <Input
                  type="text"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="bg-white text-black border-gray-300"
                />
              </div>

              {/* Comment Volume */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Comment Volume</label>
                <select
                  value={commentVolume}
                  onChange={(e) => setCommentVolume(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="500">500 comments</option>
                  <option value="1000">1000 comments</option>
                  <option value="2000">2000 comments</option>
                </select>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          {/* Extract Button */}
          <div className="flex flex-col gap-4 pt-4">
            <div className="flex items-center gap-4">
              {userPlan?.tier === 'FREE' && (
                <UsageIndicator limitKey="raw_extractions" label="Extractions" />
              )}
              <Button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  console.log('🔍 [Audience Signal Miner] Button clicked!', {
                    isExtracting,
                    hasSavedKey,
                    fullApiKeyForUse: !!fullApiKeyForUse,
                    youtubeApiKey: youtubeApiKey.trim().substring(0, 10),
                    mode,
                    topic: topic.trim().substring(0, 20),
                    videoUrl: videoUrl.trim().substring(0, 30),
                    disabled: isExtracting || 
                      (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) || 
                      (!hasSavedKey && !youtubeApiKey.trim()) ||
                      (hasSavedKey && !fullApiKeyForUse),
                  })
                  handleExtract()
                }}
                disabled={
                  isExtracting || 
                  (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) || 
                  (!hasSavedKey && !youtubeApiKey.trim()) ||
                  (hasSavedKey && !fullApiKeyForUse)
                }
                className="bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
              >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Extracting...
                </>
              ) : (
                <>
                  <Rocket className="w-4 h-4 mr-2" />
                  {mode === 'topic' ? 'Extract Comments (FREE)' : 'Analyze this video\'s comments (FREE)'}
                </>
              )}
            </Button>
            </div>
            {/* Debug info - show why button might be disabled */}
            {(
              isExtracting || 
              (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) || 
              (!hasSavedKey && !youtubeApiKey.trim()) ||
              (hasSavedKey && !fullApiKeyForUse)
            ) && (
              <div className="text-xs text-gray-500 space-y-1">
                {isExtracting && <p>⏳ Extraction in progress...</p>}
                {userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions') && (
                  <p>❌ Free extraction limit reached. Upgrade to continue.</p>
                )}
                {!hasSavedKey && !youtubeApiKey.trim() && (
                  <p>⚠️ Please enter your Google API key above.</p>
                )}
                {hasSavedKey && !fullApiKeyForUse && (
                  <p>⏳ Loading saved API key... Please wait.</p>
                )}
              </div>
            )}
            <p className="text-sm text-gray-600">
              Tip: Extraction is always free. AI report cost only applies when you generate the report.
            </p>
          </div>
        </div>
      </div>

      {/* Debug: Show extraction status */}
      {extractionStats && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
          <p className="text-sm text-blue-800">
            ✅ Extraction complete: {extractionStats.comment_count} comments extracted
            {reportStatus === 'preview' && ' · Preview ready'}
            {reportStatus === 'full' && ' · Full report ready'}
            {!previewJson && ' · Waiting for preview...'}
          </p>
        </div>
      )}

      {/* Report Preview */}
      {(() => {
        const shouldShow = (reportStatus === 'preview' || reportStatus === 'full') && extractionStats && previewJson
        console.log('🔍 [Audience Signal Miner] Preview render check:', {
          reportStatus,
          hasExtractionStats: !!extractionStats,
          hasPreviewJson: !!previewJson,
          shouldShow,
        })
        return shouldShow
      })() && (
        <ReportPreview
          extractedCount={extractionStats.comment_count}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadCommentsCSV}
          downloadCsvLabel="Download comments CSV"
          extraCsvActions={
            extractedVideos.length > 0 ? (
              <Button
                onClick={handleDownloadVideosCSV}
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={extractedVideos.length === 0}
              >
                <Download className="w-4 h-4 mr-2" />
                Download videos CSV
              </Button>
            ) : null
          }
          onGenerateReport={handleGenerateReport}
          onDownloadPDF={() => {
            if (reportHtml) {
              const blob = new Blob([reportHtml], { type: 'text/html' })
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `audience-signal-miner-report-${Date.now()}.html`
              link.click()
              URL.revokeObjectURL(url)
            }
          }}
          credits={credits}
          estimatedCredits={estimatedCredits}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport()}
          error={error}
          toolConfig={audienceSignalMinerConfig}
        />
      )}
    </div>
  )
}
