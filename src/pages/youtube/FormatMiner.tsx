import { useState, useEffect } from 'react'
import { Film, Download, Rocket, Loader2, Eye, EyeOff, TrendingUp, ChevronDown, ChevronUp, Calendar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlDocument } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { 
  extractFormatMinerData,
  generateFormatMinerReport,
  verifyToken,
  getYouTubeApiKey,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  hasGoogleApiKey,
  type YouTubeVideo,
  type YouTubeComment,
  type FormatMinerExtractResponse,
  type FormatMinerReportResponse
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isProTier } from '@/lib/tiers'
import { getErrorMessage } from '@/lib/errorHandling'
import { generateFormatMinerPreview } from '@/lib/previewUtils'
import { formatMinerConfig } from '@/lib/reportPreviewConfigs'
import { LockedFeature } from '@/components/LockedFeature'
import { FormatMinerSchedulerModal } from '@/components/FormatMinerSchedulerModal'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface FormatMinerProps {
  navigationContext?: NavigationContext | null
}

type Mode = 'topic' | 'creator'

export function FormatMiner({ navigationContext }: FormatMinerProps = {}) {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [mode, setMode] = useState<Mode>('topic')
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  const [showLockModal, setShowLockModal] = useState(false)
  const [showFormatMinerSchedulerModal, setShowFormatMinerSchedulerModal] = useState(false)
  
  // Google API Key
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>('')
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true)
  const [fullApiKeyForUse, setFullApiKeyForUse] = useState<string>('')
  
  // Inputs - Topic mode
  const [topic, setTopic] = useState('')
  const [timeframe, setTimeframe] = useState('30')
  const [region, setRegion] = useState('US')
  const [topicCommentVolume, setTopicCommentVolume] = useState('500')
  
  // Inputs - Creator mode
  const [creatorUrl, setCreatorUrl] = useState('')
  const [videoSampleSize, setVideoSampleSize] = useState('50')
  const [includeShorts, setIncludeShorts] = useState(false)
  const [includeComments, setIncludeComments] = useState(false)
  const [commentsPerVideo, setCommentsPerVideo] = useState('20')
  const [commentSort, setCommentSort] = useState<'relevance' | 'time'>('relevance')
  
  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      if (prefillData.topic) setTopic(prefillData.topic)
      if (prefillData.creator_url) setCreatorUrl(prefillData.creator_url)
      if (prefillData.mode === 'topic' || prefillData.mode === 'creator') {
        setMode(prefillData.mode)
      }
    }
  }, [navigationContext])

  // If user came from Settings -> Create schedule, auto-open scheduler modal
  useEffect(() => {
    const flag = localStorage.getItem('blitz_open_schedule')
    if (flag === 'format_miner_topic') {
      localStorage.removeItem('blitz_open_schedule')
      if (isProTier(userPlan)) {
        setShowFormatMinerSchedulerModal(true)
      } else {
        setShowLockModal(true)
      }
    }
  }, [userPlan])
  
  // Extracted data
  const [extractedVideos, setExtractedVideos] = useState<YouTubeVideo[]>([])
  const [extractedComments, setExtractedComments] = useState<YouTubeComment[]>([])
  const [extractionStats, setExtractionStats] = useState<{
    videos_found: number
    creators_found?: number
    mode: Mode
    topic?: string
    creator_name?: string
  } | null>(null)
  
  // Report response (for comments from report)
  const [reportResponse, setReportResponse] = useState<FormatMinerReportResponse | null>(null)
  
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
    if (!token) {
      setError('Please log in first')
      return
    }

    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    
    if (!apiKeyToUse) {
      setError('Please enter your Google API key')
      return
    }

    // Validate inputs based on mode
    if (mode === 'topic' && !topic.trim()) {
      setError('Enter a topic to continue.')
      return
    }
    if (mode === 'creator' && !creatorUrl.trim()) {
      setError('Paste a creator/channel link to continue.')
      return
    }

    // Check FREE tier limits
    if (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) {
      setError('You have reached your free extraction limit. Upgrade to continue.')
      return
    }

    setIsExtracting(true)
    setError(null)
    setReportStatus('extracted')
    setExtractedVideos([])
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
        extractPayload.comment_volume = parseInt(topicCommentVolume, 10)
      } else {
        extractPayload.creator_url = creatorUrl.trim()
        extractPayload.video_sample_size = parseInt(videoSampleSize, 10)
        extractPayload.include_shorts = includeShorts
        extractPayload.include_comments = includeComments
        if (includeComments) {
          extractPayload.comments_per_video = parseInt(commentsPerVideo, 10)
          extractPayload.comment_sort = commentSort
        }
      }

      const response: FormatMinerExtractResponse = await extractFormatMinerData(extractPayload)

      // Debug: Log full response to see what backend returns
      console.log('🔍 [Format Miner] Full extraction response:', {
        responseKeys: Object.keys(response),
        hasVideos: !!(response.videos?.length),
        videosCount: response.videos?.length,
        hasComments: !!(response as any).comments?.length,
        hasCommentsData: !!(response as any).comments_data?.length,
        hasCommentsCsvData: !!(response as any).comments_csv_data?.length,
        stats: response.stats,
        includeCommentsRequested: includeComments
      })

      setExtractedVideos(response.videos || [])

      // Comments might come from extraction if includeComments was true
      // Check multiple possible field names from backend
      const comments = response.comments ||
        response.comments_data ||
        response.comments_csv_data ||
        (response as any).commentsData ||
        []

      if (comments.length > 0) {
        console.log('✅ [Format Miner] Comments extracted:', comments.length)
        setExtractedComments(comments)
      } else if (includeComments && response.stats?.comments_fetched && response.stats.comments_fetched > 0) {
        // Backend reports comments were fetched but not in response array
        console.log('⚠️ [Format Miner] Comments fetched but not in response:', response.stats.comments_fetched)
      }

      setExtractionStats(response.stats)
      
      // Generate exciting preview JSON using preview utility
      const preview = generateFormatMinerPreview(
        response.videos || [],
        response.creators || [],
        mode
      )
      setPreviewJson(preview)
      setReportStatus('preview')
    } catch (err: any) {
      console.error('Extraction error:', err)
      const friendlyError = getErrorMessage(err)
      setError(friendlyError || 'Failed to extract data. Please try again.')
    } finally {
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
      }

      if (mode === 'topic') {
        reportPayload.topic = topic.trim()
        reportPayload.timeframe = parseInt(timeframe, 10)
        reportPayload.region = region
      } else {
        reportPayload.creator_url = creatorUrl.trim()
        reportPayload.video_sample_size = parseInt(videoSampleSize, 10)
        reportPayload.include_shorts = includeShorts
        reportPayload.include_comments = includeComments
        if (includeComments) {
          reportPayload.comments_per_video = parseInt(commentsPerVideo, 10)
          reportPayload.comment_sort = commentSort
        }
      }

      const response: FormatMinerReportResponse = await generateFormatMinerReport(reportPayload)
      
      // Store report response for comments CSV
      setReportResponse(response)
      
      // Comments might come from report response
      if ((response as any).comments_csv_data) {
        setExtractedComments((response as any).comments_csv_data || [])
      }
      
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
        'Format Miner Report',
        {
          badgeTitle: '🎬 FORMAT MINER REPORT',
          rows: [
            { label: 'Mode', value: mode === 'topic' ? 'By Topic' : 'By Creator' },
            { label: mode === 'topic' ? 'Topic' : 'Creator', value: mode === 'topic' ? topic : extractionStats.creator_name || 'N/A' },
            { label: 'Videos Analyzed', value: String(response.stats.videos_analyzed) },
          ],
        }
      )
      
      setReportHtml(html)
      setReportStatus('full')
    } catch (err: any) {
      console.error('Report generation error:', err)
      const friendlyError = getErrorMessage(err)
      setError(friendlyError || 'Failed to generate report. Please try again.')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleDownloadVideosCSV = () => {
    if (extractedVideos.length === 0) {
      setError('No videos to download')
      return
    }

    console.log('📥 [Format Miner] Downloading videos CSV:', {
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
    link.download = `format-miner-videos-${mode}-${Date.now()}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleDownloadCommentsCSV = () => {
    // Use comments from report if available, otherwise use comments from extraction
    let commentsData: Array<{
      Comment_Text: string
      Likes: number
      Video_Title: string
      Video_URL: string
    }> = []

    if (reportResponse && (reportResponse as any).comments_csv_data && (reportResponse as any).comments_csv_data.length > 0) {
      // Use comment-level CSV from Format Miner report
      commentsData = (reportResponse as any).comments_csv_data.map((comment: any) => ({
        Comment_Text: comment.Comment_Text || comment.comment_text || comment.text || '',
        Likes: comment.Likes || comment.likes || comment.like_count || 0,
        Video_Title: comment.Video_Title || comment.video_title || '',
        Video_URL: comment.Video_URL || comment.video_url || comment.Video_ID || '',
      }))
    } else if (extractedComments.length > 0) {
      // Use comments from free extraction
      commentsData = extractedComments.map((comment: any) => ({
        Comment_Text: comment.Comment_Text || comment.comment_text || comment.text || '',
        Likes: comment.Likes || comment.likes || comment.like_count || 0,
        Video_Title: comment.Video_Title || comment.video_title || '',
        Video_URL: comment.Video_URL || comment.video_url || comment.Video_ID || '',
      }))
    }

    if (commentsData.length === 0) {
      setError('No comments to download')
      return
    }

    console.log('📥 [Format Miner] Downloading comments CSV:', {
      commentsCount: commentsData.length,
      source: reportResponse && (reportResponse as any).comments_csv_data ? 'report' : 'extraction',
    })

    // Download comment-level CSV
    const headers = ['Comment_Text', 'Likes', 'Video_Title', 'Video_URL']
    const rows = commentsData.map(comment => [
      comment.Comment_Text,
      comment.Likes,
      comment.Video_Title,
      comment.Video_URL,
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
    link.download = `format-miner-comments-${mode}-${Date.now()}.csv`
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

  const chips = ['Content Creators', 'Marketing', 'Trend Analysis', 'Viral Content', 'YouTube Strategy']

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
            <Film className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Format Miner</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            What content formats work?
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
            Discovers viral YouTube trends by analyzing high-performing videos. Identifies trending topics, patterns, and opportunities for creators and businesses.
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
          <p className="text-black mb-4">Choose how you want to analyze formats.</p>
          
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
                  Explore what's working in a niche.
                </p>
              </div>
            </button>

            {/* By Creator Mode */}
            <button
              type="button"
              onClick={() => setMode('creator')}
              className={cn(
                "relative p-5 rounded-lg text-left transition-all",
                mode === 'creator'
                  ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                  : "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
              )}
            >
              {mode === 'creator' && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
              )}
              
              <div className="mt-6 space-y-2">
                <h3 className={cn(
                  "font-semibold text-lg",
                  mode === 'creator' ? "text-black font-bold" : "text-black"
                )}>
                  By Creator
                </h3>
                <p className={cn(
                  "text-sm leading-relaxed",
                  mode === 'creator' ? "text-gray-900" : "text-gray-700"
                )}>
                  Reverse engineer a creator's playbook.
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
              Mode: {mode === 'topic' ? 'By Topic' : 'By Creator'}
            </span>
          </div>

          {mode === 'topic' ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Topic */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Topic</label>
                <Input
                  type="text"
                  placeholder="e.g., productivity apps"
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
                  value={topicCommentVolume}
                  onChange={(e) => setTopicCommentVolume(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="100">100 comments</option>
                  <option value="500">500 comments</option>
                  <option value="1000">1000 comments</option>
                  <option value="2000">2000 comments</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Channel URL */}
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium text-black">Channel URL or Handle *</label>
                <Input
                  type="text"
                  placeholder="https://www.youtube.com/@mkbhd or @mkbhd or channel URL"
                  value={creatorUrl}
                  onChange={(e) => setCreatorUrl(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="bg-white text-black border-gray-300"
                />
              </div>

              {/* Video Sample Size */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Video Sample Size *</label>
                <select
                  value={videoSampleSize}
                  onChange={(e) => setVideoSampleSize(e.target.value)}
                  disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="20">20 videos</option>
                  <option value="50">50 videos</option>
                  <option value="100">100 videos</option>
                </select>
              </div>

              {/* Include Shorts Toggle */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Include Shorts</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeShorts(!includeShorts)}
                    disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                    className={cn(
                      "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                      includeShorts ? "bg-blue-500" : "bg-gray-300",
                      (isExtracting || (!hasSavedKey && !youtubeApiKey.trim())) && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                        includeShorts ? "translate-x-6" : "translate-x-1"
                      )}
                    />
                  </button>
                  <span className="text-sm text-gray-600">{includeShorts ? 'Yes' : 'No'}</span>
                </div>
              </div>

              {/* Include Comments Toggle */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Include Comments</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeComments(!includeComments)}
                    disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                    className={cn(
                      "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                      includeComments ? "bg-blue-500" : "bg-gray-300",
                      (isExtracting || (!hasSavedKey && !youtubeApiKey.trim())) && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                        includeComments ? "translate-x-6" : "translate-x-1"
                      )}
                    />
                  </button>
                  <span className="text-sm text-gray-600">{includeComments ? 'Yes' : 'No'}</span>
                </div>
              </div>

              {/* Comments per video (only if Include Comments is ON) */}
              {includeComments && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-black">Comments per Video</label>
                  <select
                    value={commentsPerVideo}
                    onChange={(e) => setCommentsPerVideo(e.target.value)}
                    disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="20">20 comments</option>
                    <option value="50">50 comments</option>
                    <option value="100">100 comments</option>
                  </select>
                </div>
              )}

              {/* Comment sort (only if Include Comments is ON) */}
              {includeComments && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-black">Comment Sort</label>
                  <select
                    value={commentSort}
                    onChange={(e) => setCommentSort(e.target.value as 'relevance' | 'time')}
                    disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="relevance">Top (relevance)</option>
                    <option value="time">Newest</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          {/* Extract Button */}
          <div className="flex items-center gap-4 pt-4">
            {userPlan?.tier === 'FREE' && (
              <UsageIndicator limitKey="raw_extractions" label="Extractions" />
            )}
            <Button
              onClick={handleExtract}
              disabled={isExtracting || (userPlan?.tier === 'FREE' && hasReachedLimit(userPlan.entitlements, 'raw_extractions')) || (!hasSavedKey && !youtubeApiKey.trim())}
              className="bg-red-500 hover:bg-red-600 text-white"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Extracting...
                </>
              ) : (
                <>
                  <Rocket className="w-4 h-4 mr-2" />
                  Extract Data (FREE)
                </>
              )}
            </Button>
            <p className="text-sm text-gray-600">
              Tip: Extraction is always free. AI report cost only applies when you generate the report.
            </p>
          </div>
        </div>
      </div>

      {/* Report Preview */}
      {reportStatus !== 'extracted' && extractionStats && (
        <ReportPreview
          extractedCount={extractionStats.videos_found}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadVideosCSV}
          downloadCsvLabel="Download videos CSV"
          extraCsvActions={
            // Show button for:
            // - Topic mode (comments always extracted)
            // - Creator mode when includeComments is enabled
            (mode === 'topic' || (mode === 'creator' && includeComments)) ? (
              (() => {
                const hasComments = extractedComments.length > 0 ||
                  (reportResponse && (reportResponse as any).comments_csv_data && (reportResponse as any).comments_csv_data.length > 0)
                return (
                  <Button
                    onClick={handleDownloadCommentsCSV}
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                    disabled={!hasComments}
                    title={!hasComments ? 'Comments will be available after extraction' : 'Download comments as CSV'}
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download comments CSV
                  </Button>
                )
              })()
            ) : null
          }
          onGenerateReport={handleGenerateReport}
          onDownloadPDF={() => {
            if (reportHtml) {
              const blob = new Blob([reportHtml], { type: 'text/html' })
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `format-miner-report-${Date.now()}.html`
              link.click()
              URL.revokeObjectURL(url)
            }
          }}
          credits={credits}
          estimatedCredits={estimatedCredits}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport()}
          error={error}
          toolConfig={formatMinerConfig}
        />
      )}

      {/* Floating Schedule Button - Only show for Topic mode */}
      {mode === 'topic' && (
        <div className="fixed bottom-6 right-6 z-40">
          <Button
            onClick={() => {
              if (isProTier(userPlan)) {
                setShowFormatMinerSchedulerModal(true)
              } else {
                setShowLockModal(true)
              }
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white shadow-lg px-6 py-3 rounded-full flex items-center gap-2"
          >
            <Calendar className="w-5 h-5" />
            Schedule weekly
          </Button>
        </div>
      )}

      {/* Format Miner Scheduler Modal */}
      <FormatMinerSchedulerModal
        isOpen={showFormatMinerSchedulerModal}
        onClose={() => setShowFormatMinerSchedulerModal(false)}
        onSuccess={() => {
          // keep open; success state handles dismissal
        }}
        initialTopic={topic}
      />

      {/* Lock Modal for non-PRO users */}
      {showLockModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowLockModal(false)}>
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-2xl font-bold text-black mb-4">Weekly Format Monitor (Pro Only)</h2>
            <p className="text-gray-600 mb-6">Schedule weekly Format Miner reports to track content trends automatically.</p>
            <Button
              onClick={() => {
                window.open('https://blitzresearch.netlify.app/landingpage.html#pricing', '_blank')
                setShowLockModal(false)
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white w-full"
            >
              Upgrade to Pro
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
