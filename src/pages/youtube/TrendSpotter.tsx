import { useState, useEffect } from 'react'
import { TrendingUp, Download, Rocket, CheckCircle, Loader2, Eye, EyeOff, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlDocument } from '@/lib/utils'
import { marked } from 'marked'
import { useAuth } from '@/contexts/AuthContext'
import { hasEnoughCredits, isZeroCredits, CREDIT_TIERS, estimateCredits, getExactCreditEstimate, DataSizeBucket, ReportType } from '@/lib/credits'
import { 
  extractYouTubeTrendData, 
  generateYouTubeTrendReport,
  verifyToken,
  getApiKeyStatus,
  getYouTubeApiKey,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  hasGoogleApiKey,
  getMaskedGoogleApiKey,
  type YouTubeVideo,
  type YouTubeTrendSpotterDataResponse,
  type YouTubeTrendSpotterResponse
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { trendSpotterConfig } from '@/lib/reportPreviewConfigs'
import { generateTrendSpotterPreview, type PreviewJson } from '@/lib/previewUtils'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isFreeExtractionLimitReached, isFreeReportLimitReached } from '@/lib/tiers'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface TrendSpotterProps {
  navigationContext?: NavigationContext | null
}

export function TrendSpotter({ navigationContext }: TrendSpotterProps = {}) {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  
  // Step 1: Google API Key (same for YouTube and Maps)
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>('')
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true) // Default ON
  const [fullApiKeyForUse, setFullApiKeyForUse] = useState<string>('') // Full key for API calls
  
  // Step 2: Inputs
  const [topic, setTopic] = useState('')
  const [timeframe, setTimeframe] = useState('30')
  const [region, setRegion] = useState('US')

  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      
      // Pre-fill topic/keyword
      if (prefillData.topic) {
        setTopic(prefillData.topic)
      }
    }
  }, [navigationContext])
  
  // Step 3: Extracted data
  const [extractedVideos, setExtractedVideos] = useState<YouTubeVideo[]>([])
  const [extractedComments, setExtractedComments] = useState<Array<{
    Comment_Text: string
    Likes: number
    Video_Title: string
    Video_ID: string
  }>>([])
  const [extractionStats, setExtractionStats] = useState<{
    videos_found: number
    comments_collected: number
    topic: string
    timeframe: number
    region: string
  } | null>(null)
  
  // Report preview state
  const [reportStatus, setReportStatus] = useState<'extracted' | 'preview' | 'full'>('extracted')
  const [previewJson, setPreviewJson] = useState<PreviewJson | null>(null)
  // Note: ReportPreview manages its own confirmation modal + accordion state.
  
  // Step 5: Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [reportResponse, setReportResponse] = useState<YouTubeTrendSpotterResponse | null>(null)
  const [creditBreakdown, setCreditBreakdown] = useState<{
    base_credits?: number
    data_size_bucket?: DataSizeBucket
    credits_used?: number
    report_type?: ReportType
  } | null>(null)

  // Fetch full API key when saved key exists (try YouTube first, then Maps)
  useEffect(() => {
    const fetchFullKey = async () => {
      if (hasSavedKey && token && !fullApiKeyForUse) {
        try {
          // Try YouTube endpoint first
          let response
          try {
            response = await getYouTubeApiKey(token)
          } catch {
            // If YouTube fails, try Maps endpoint (same key)
            const { getGoogleMapsApiKey } = await import('@/lib/api')
            response = await getGoogleMapsApiKey(token)
          }
          if (response.api_key) {
            setFullApiKeyForUse(response.api_key)
          }
        } catch (err) {
          console.error('Failed to fetch full API key:', err)
          // Silently fail - user can still enter key manually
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
        .catch(() => {
          // Silently fail - credits will update after report generation
        })
    }
  }, [token, setCredits])

  const handleExtract = async () => {
    console.log('🔍 [Trend Spotter] Extract button clicked')
    
    if (!token) {
      console.error('❌ [Trend Spotter] No token')
      setError('Please log in first')
      return
    }

    // Use saved key if available, otherwise use user-entered key
    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    
    if (!apiKeyToUse) {
      console.error('❌ [Trend Spotter] No API key')
      setError('Please enter a Google API key (used for both YouTube and Maps)')
      return
    }

    if (!topic.trim()) {
      console.error('❌ [Trend Spotter] No topic')
      setError('Please enter a topic')
      return
    }

    const timeframeNum = parseInt(timeframe, 10)
    if (isNaN(timeframeNum) || timeframeNum < 1 || timeframeNum > 365) {
      console.error('❌ [Trend Spotter] Invalid timeframe:', timeframe)
      setError('Timeframe must be between 1 and 365 days')
      return
    }

    console.log('✅ [Trend Spotter] Starting extraction...', { topic, timeframe, region })
    setError(null)
    setIsExtracting(true)
    
    // Clear old data when starting a new extraction
    setExtractedVideos([])
    setExtractedComments([])
    setExtractionStats(null)
    setPreviewJson(null)
    setReportStatus('extracted')
    setReportHtml(null)
    setReportResponse(null)
    setCreditBreakdown(null)

    try {
      // Save key if user provided a new one and wants to save it (save to BOTH endpoints)
      if (!hasSavedKey && youtubeApiKey.trim() && saveKeyToAccount) {
        try {
          console.log('💾 [Trend Spotter] Saving Google API key to account (both Maps and YouTube)...')
          // Save to both endpoints since it's the same key
          const [mapsResponse, youtubeResponse] = await Promise.all([
            saveGoogleMapsApiKey(token, youtubeApiKey.trim()),
            saveYouTubeApiKey(token, youtubeApiKey.trim()),
          ])
          console.log('✅ [Trend Spotter] API key save response:', { mapsResponse, youtubeResponse })
          
          // Wait for status refresh to complete
          await refreshApiKeyStatus()
          
          // Verify the key was saved
          const updatedStatus = await getApiKeyStatus(token)
          console.log('✅ [Trend Spotter] Updated API key status:', updatedStatus)
          
          if (!updatedStatus?.youtube?.has_key) {
            console.warn('⚠️ [Trend Spotter] API key status not updated after save')
            setError('API key saved but status not updated. Please refresh the page.')
            return
          } else {
            console.log('✅ [Trend Spotter] API key successfully saved and verified')
          }
        } catch (saveErr) {
          console.error('❌ [Trend Spotter] Failed to save API key:', saveErr)
          setError(`Failed to save API key: ${saveErr instanceof Error ? saveErr.message : 'Unknown error'}`)
          return // Don't proceed with extraction if save fails
        }
      }

      const response = await extractYouTubeTrendData(
        token,
        apiKeyToUse,
        topic.trim(),
        timeframeNum,
        region
      )
      
      console.log('✅ [Trend Spotter] Extraction successful:', {
        videos: response.csv_data?.length || 0,
        comments: response.comments_csv_data?.length || 0,
        stats: response.stats
      })
      
      setExtractedVideos(response.csv_data)
      // Store comments from free extraction (convert Video_ID to Video_URL format)
      const commentsWithUrls = response.comments_csv_data.map(comment => ({
        Comment_Text: comment.Comment_Text,
        Likes: comment.Likes,
        Video_Title: comment.Video_Title,
        Video_URL: `https://youtube.com/watch?v=${comment.Video_ID}`,
      }))
      setExtractedComments(commentsWithUrls)
      setExtractionStats(response.stats)
      
      // Generate preview
      const preview = generateTrendSpotterPreview(
        response.csv_data || [],
        commentsWithUrls.map(c => ({ text: c.Comment_Text }))
      )
      setPreviewJson(preview)
      setReportStatus('extracted')
    } catch (err) {
      console.error('❌ [Trend Spotter] Extraction error:', err)
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('YouTube API')) {
          setError(err.message)
        } else if (err.message.includes('Network error')) {
          setError('Network error. Please check your connection.')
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

  const handleGenerateReport = () => {
    // ReportPreview component handles confirmation modal internally
  }

  const confirmGenerateReport = async () => {
    console.log('🔍 [Trend Spotter] Generate Report button clicked')
    
    if (!token) {
      console.error('❌ [Trend Spotter] No token')
      setError('Please log in first')
      return
    }
    
    if (!extractedVideos.length) {
      console.error('❌ [Trend Spotter] No extracted videos')
      setError('Please extract data first')
      return
    }

    if (!hasEnoughCredits(credits, 'QUICK')) {
      console.error('❌ [Trend Spotter] Insufficient credits:', credits)
      setError(`Insufficient credits. Need ${CREDIT_TIERS.QUICK.credits} credits (you have ${credits}).`)
      return
    }

    console.log('✅ [Trend Spotter] Starting report generation...')
    setError(null)
    setIsGenerating(true)

    // Use saved key if available, otherwise use user-entered key
    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()

    try {
      const response = await generateYouTubeTrendReport({
        token,
        youtube_api_key: apiKeyToUse,
        topic: topic.trim(),
        timeframe: parseInt(timeframe, 10),
        region,
        videos: extractedVideos,
        report_type: 'QUICK', // 10 credits
      })
      
      console.log('✅ [Trend Spotter] Report generation successful:', {
        report_length: response.report?.length || 0,
        credits_remaining: response.credits_remaining
      })
      
      // Store credit breakdown
      setCreditBreakdown({
        base_credits: response.base_credits,
        data_size_bucket: response.data_size_bucket,
        credits_used: response.credits_used,
        report_type: response.report_type,
      })
      
      setReportResponse(response)
      const html = markdownToHtmlDocument(
        response.report,
        `BlitzResearch YouTube Trend Report - ${topic}`,
        {
          badgeTitle: '📊 YOUTUBE TREND SPOTTER REPORT',
          rows: [
            { label: 'Topic', value: topic },
            { label: 'Timeframe', value: `${timeframe} days` },
            { label: 'Region', value: region },
            { label: 'Videos Analyzed', value: String(response.stats?.videos_analyzed ?? extractedVideos.length) },
            { label: 'Comments Analyzed', value: (response.stats?.comments_analyzed ?? extractionStats?.comments_collected ?? 0).toLocaleString() },
          ],
          footerText: 'Professional trend analysis report generated using BlitzResearch',
        }
      )
      setReportHtml(html)
      setCredits(response.credits_remaining)
      setReportStatus('full')
    } catch (err) {
      console.error('❌ [Trend Spotter] Report generation error:', err)
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Insufficient credits')) {
          setError(err.message)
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

  const handleDownloadVideoListCSV = () => {
    if (!extractedVideos.length) {
      console.error('❌ [Trend Spotter] No videos to download')
      setError('No videos available to download. Please extract data first.')
      return
    }

    try {
      console.log('📥 [Trend Spotter] Downloading video list CSV with', extractedVideos.length, 'videos')
      
      // Convert videos to CSV
      const headers = ['Video_Title', 'Channel_Name', 'Views', 'Subscribers', 'Viral_Score', 'Published_Date', 'Days_Ago', 'Likes', 'Comments', 'Video_URL']
      const rows = extractedVideos.map(v => [
        v.Video_Title,
        v.Channel_Name,
        v.Views,
        v.Subscribers,
        v.Viral_Score,
        v.Published_Date,
        v.Days_Ago,
        v.Likes,
        v.Comments,
        v.Video_URL,
      ])

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n')

      const blob = new Blob([csvContent], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `youtube_trend_videos_${topic.replace(/[^a-z0-9]/gi, '_')}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      
      console.log('✅ [Trend Spotter] Video list CSV download initiated')
    } catch (err) {
      console.error('❌ [Trend Spotter] CSV download error:', err)
      setError('Failed to download CSV. Please try again.')
    }
  }

  const handleDownloadCommentsCSV = () => {
    // Use comments from report if available, otherwise use comments from free extraction
    let commentsData: Array<{
      Comment_Text: string
      Likes: number
      Video_Title: string
      Video_URL: string
    }> = []

    if (reportResponse && reportResponse.comments_csv_data && reportResponse.comments_csv_data.length > 0) {
      // Use comment-level CSV from Trend Spotter report
      commentsData = reportResponse.comments_csv_data.map(comment => ({
        Comment_Text: comment.Comment_Text,
        Likes: comment.Likes,
        Video_Title: comment.Video_Title,
        Video_URL: comment.Video_URL || `https://youtube.com/watch?v=${comment.Video_ID}`,
      }))
    } else if (extractedComments.length > 0) {
      // Use comments from free extraction
      commentsData = extractedComments
    } else {
      console.error('❌ [Trend Spotter] No comments to download')
      setError('No comments available to download. Please extract data first.')
      return
    }

    try {
      console.log('📥 [Trend Spotter] Downloading comments CSV with', commentsData.length, 'comments')
      
      // Download comment-level CSV
      const headers = ['Comment_Text', 'Likes', 'Video_Title', 'Video_URL']
      const rows = commentsData.map(comment => [
        comment.Comment_Text,
        comment.Likes,
        comment.Video_Title,
        comment.Video_URL,
      ])

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n')

      const blob = new Blob([csvContent], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `youtube_trend_comments_${topic.replace(/[^a-z0-9]/gi, '_')}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      
      console.log('✅ [Trend Spotter] Comments CSV download initiated')
    } catch (err) {
      console.error('❌ [Trend Spotter] Comments CSV download error:', err)
      setError('Failed to download comments CSV. Please try again.')
    }
  }

  const handleDownloadReport = () => {
    if (!reportResponse) {
      console.error('❌ [Trend Spotter] No report to download')
      setError('No report available to download. Please generate the report first.')
      return
    }

    try {
      console.log('📥 [Trend Spotter] Downloading report')
      
      // Convert markdown to HTML if needed
    let htmlContent = reportResponse.report
    const isAlreadyHtml = htmlContent.trim().startsWith('<!DOCTYPE') || htmlContent.trim().startsWith('<html')
    
    if (!isAlreadyHtml) {
      // Convert markdown to HTML
      const markdownHtml = marked.parse(htmlContent, {
        breaks: true,
        gfm: true,
      }) as string
      
      // Wrap in full HTML document
      htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>BlitzResearch YouTube Trend Report - ${topic}</title>
    <style>
        body { font-family: 'Segoe UI', sans-serif; line-height: 1.6; color: #333; max-width: 900px; margin: 0 auto; padding: 40px; background: #f4f4f4; }
        .container { background: white; padding: 60px; border-radius: 8px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
        h1 { color: #2c3e50; border-bottom: 3px solid #3498db; padding-bottom: 15px; margin-bottom: 30px; }
        h2 { color: #34495e; border-left: 5px solid #3498db; padding-left: 15px; background: #f8f9fa; padding: 10px; margin-top: 40px; }
        h3 { color: #666; margin-top: 25px; font-weight: 600; }
        li { margin-bottom: 8px; }
        code { background: #f1f3f5; padding: 15px; display: block; border-radius: 4px; margin: 15px 0; font-family: monospace; }
        .footer { margin-top: 50px; text-align: center; color: #888; font-size: 0.8em; border-top: 1px solid #ddd; padding-top: 20px; }
        table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        th { text-align: left; padding: 10px; border-bottom: 2px solid #f1f1f1; }
        td { padding: 10px; border-bottom: 1px solid #f9f9f9; }
        a { color: #3498db; text-decoration: none; }
        a:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <div class="container">
        <div style="background: #f8f9fa; border: 2px solid #3498db; border-radius: 8px; padding: 20px; margin-bottom: 30px; text-align: center;">
            <h3 style="margin: 0 0 15px 0; color: #2c3e50; border: none;">📊 YOUTUBE TREND SPOTTER REPORT</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; text-align: left;">
                <div><strong>Topic:</strong> ${topic}</div>
                <div><strong>Timeframe:</strong> ${timeframe} days</div>
                <div><strong>Region:</strong> ${region}</div>
                <div><strong>Videos Analyzed:</strong> ${reportResponse.stats.videos_analyzed}</div>
                <div><strong>Comments Analyzed:</strong> ${reportResponse.stats.comments_analyzed.toLocaleString()}</div>
                <div><strong>Generated:</strong> ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                <div style="grid-column: 1 / -1; text-align: center; margin-top: 10px; padding-top: 15px; border-top: 1px solid #dee2e6;"><strong>Powered by BlitzResearch Systems</strong></div>
            </div>
        </div>
        ${markdownHtml}
        <div class="footer">
            <p><strong>Professional trend analysis report generated using BlitzResearch</strong> | Analyzing viral YouTube content</p>
        </div>
    </div>
</body>
</html>`
    }

      const blob = new Blob([htmlContent], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `youtube_trend_${topic.replace(/[^a-z0-9]/gi, '_')}_report.html`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      
      console.log('✅ [Trend Spotter] Report download initiated')
    } catch (err) {
      console.error('❌ [Trend Spotter] Report download error:', err)
      setError('Failed to download report. Please try again.')
    }
  }

  // Get preview data (first 10 rows)
  const previewData = extractedVideos.slice(0, 10)

  // Get unique channels count
  const uniqueChannels = new Set(extractedVideos.map(v => v.Channel_Name)).size

  return (
    <div className="space-y-8">
      {/* Legacy Tool Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
        <p className="text-sm text-amber-800 mb-3">
          <strong>This tool has moved.</strong> We've simplified YouTube into two focused tools:
        </p>
        <div className="flex gap-3">
          <Button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('blitz:navigate', {
                detail: { mainNav: 'YouTube', nestedNav: 'Format Miner', prefillData: { topic: topic, mode: 'topic' } }
              }))
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm"
          >
            Go to Format Miner
          </Button>
          <Button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('blitz:navigate', {
                detail: { mainNav: 'YouTube', nestedNav: 'Audience Signal Miner', prefillData: { topic: topic, mode: 'topic' } }
              }))
            }}
            variant="outline"
            className="text-sm"
          >
            Go to Audience Signal Miner
          </Button>
        </div>
      </div>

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
            <TrendingUp className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Trend Spotter</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Discover viral YouTube trends and analyze what's working.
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
            Discovers viral YouTube trends by analyzing high-performing videos. Identifies trending topics, patterns, and opportunities for content creators and businesses.
          </p>

          {/* Chips */}
          <div className="flex flex-wrap gap-2">
            {['Content Creators', 'Marketing', 'Trend Analysis', 'Viral Content', 'YouTube Strategy'].map((chip) => (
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
            <div className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center text-white font-semibold text-sm flex-shrink-0",
              "bg-blue-500"
            )}>
              2
            </div>
            <h2 className="text-2xl font-semibold text-black">Google API Key</h2>
          </div>

          <div className="ml-12 space-y-4">
            {/* Show input for new key */}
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

      {/* Step 3: Inputs (or Step 2 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className={cn(
            "w-8 h-8 rounded-full flex items-center justify-center text-white font-semibold text-sm flex-shrink-0",
            (hasSavedKey || youtubeApiKey.trim()) ? "bg-blue-500" : "bg-gray-400"
          )}>
            {hasSavedKey ? 2 : 3}
          </div>
          <h2 className="text-2xl font-semibold text-black">Inputs</h2>
        </div>

        <div className="ml-12 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Extract Button */}
          <div className="flex items-start gap-4">
            <div className="flex flex-col gap-2">
              <Button
                onClick={handleExtract}
                disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim()) || !topic.trim() || isFreeExtractionLimitReached(userPlan)}
                className="bg-red-500 hover:bg-red-600 text-white px-6 py-6 disabled:opacity-50"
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
              <UsageIndicator limitKey="raw_extractions" label="Extractions" />
              {userPlan?.tier === 'FREE' && (
                <UsageIndicator limitKey="ai_quick_reports" label="AI Reports" />
              )}
            </div>
            <div className="flex-1">
              <p className="text-sm text-gray-600">
                Tip: Extraction is always free. AI report cost only applies when you generate the report.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Step 4: Data Preview (or Step 3 if API key is saved, only after extraction) */}
      {extractedVideos.length > 0 && extractionStats && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 3 : 4}
            </div>
            <h2 className="text-2xl font-semibold text-black">Data Preview</h2>
          </div>

          <div className="ml-12 space-y-6">
            {/* Summary Statistics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Videos Found</div>
                <div className="text-2xl font-bold text-black">{extractionStats.videos_found}</div>
                <div className="text-xs text-gray-500">viral videos</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Channels</div>
                <div className="text-2xl font-bold text-black">{uniqueChannels}</div>
                <div className="text-xs text-gray-500">unique channels</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Comments</div>
                <div className="text-2xl font-bold text-black">{extractionStats.comments_collected}</div>
                <div className="text-xs text-gray-500">collected</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Topic</div>
                <div className="text-lg font-bold text-black truncate">{extractionStats.topic}</div>
                <div className="text-xs text-gray-500">{extractionStats.timeframe} days</div>
              </div>
            </div>

            {/* Success Message */}
            <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <span className="text-green-800 font-medium">
                Pulled {extractionStats.videos_found} videos
              </span>
            </div>

            {/* Preview Table */}
            <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
              <div className="p-4 border-b border-gray-300 bg-gray-50">
                <h3 className="font-semibold text-black">Preview (first 10 rows)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-300">
                    <tr>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Title</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Channel</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Views</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Viral Score</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Days Ago</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.map((row, idx) => (
                      <tr key={idx} className="border-b border-gray-200">
                        <td className="px-4 py-3 text-sm text-gray-700 max-w-xs truncate">{row.Video_Title}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Channel_Name}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Views.toLocaleString()}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Viral_Score}x</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Days_Ago}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report Preview */}
      {extractedVideos.length > 0 && previewJson && (
        <ReportPreview
          extractedCount={extractionStats?.videos_found || extractedVideos.length}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadVideoListCSV}
          extraCsvActions={
            <Button
              onClick={handleDownloadCommentsCSV}
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              disabled={
                extractedComments.length === 0 &&
                (!reportResponse || !reportResponse.comments_csv_data || reportResponse.comments_csv_data.length === 0)
              }
            >
              <Download className="w-4 h-4 mr-2" />
              Download Comments CSV
            </Button>
          }
          onGenerateReport={confirmGenerateReport}
          error={error}
          onDownloadPDF={() => {
            if (reportHtml) {
              const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8;' })
              const link = document.createElement('a')
              const url = URL.createObjectURL(blob)
              link.setAttribute('href', url)
              link.setAttribute('download', `trend_spotter_report_${topic.replace(/[^a-z0-9]/gi, '_')}.html`)
              link.style.visibility = 'hidden'
              document.body.appendChild(link)
              link.click()
              document.body.removeChild(link)
            }
          }}
          credits={credits}
          estimatedCredits={(() => {
            const commentCount = extractionStats?.comments_collected || 0
            if (commentCount <= 0) return CREDIT_TIERS.QUICK.credits
            const est = estimateCredits(commentCount, 'comments', 'QUICK')
            return getExactCreditEstimate('QUICK', est.bucket) ?? CREDIT_TIERS.QUICK.credits
          })()}
          isGenerating={isGenerating}
          canGenerate={extractedVideos.length > 0 && !isZeroCredits(credits) && hasEnoughCredits(credits, 'QUICK') && !isFreeReportLimitReached(userPlan)}
          toolConfig={trendSpotterConfig}
        />
      )}

      {/* Step 4: Output Options (or Step 3 if API key is saved, only after extraction) - OLD, REPLACED BY ReportPreview */}
      {false && extractedVideos.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                {hasSavedKey ? 3 : 4}
              </div>
              <h2 className="text-2xl font-semibold text-black">Output Options</h2>
            </div>
          </div>

          <div className="ml-12">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* DIY Analysis Card */}
              <div className="bg-gray-100 border border-gray-300 rounded-lg p-6">
                <h3 className="font-semibold text-lg text-black mb-2">DIY Analysis</h3>
                <p className="text-sm text-gray-700 mb-4">
                  Download extracted data for your own analysis.
                </p>
                <div className="space-y-2">
                  <Button
                    onClick={handleDownloadVideoListCSV}
                    disabled={!extractedVideos.length}
                    className="w-full bg-green-500 hover:bg-green-600 text-white disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Video List (FREE)
                  </Button>
                  <div className="text-xs text-gray-600 text-center">Extracted videos from preview</div>
                  
                  <Button
                    onClick={handleDownloadCommentsCSV}
                    disabled={extractedComments.length === 0 && (!reportResponse || !reportResponse.comments_csv_data || reportResponse.comments_csv_data.length === 0)}
                    className="w-full bg-blue-500 hover:bg-blue-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Comments CSV
                  </Button>
                  <div className="text-xs text-gray-600 text-center">
                    {reportResponse && reportResponse.comments_csv_data && reportResponse.comments_csv_data.length > 0 
                      ? `${reportResponse.comments_csv_data.length} comments from report` 
                      : extractedComments.length > 0
                      ? `${extractedComments.length} comments from extraction`
                      : 'Available after extraction'}
                  </div>
                </div>
              </div>

              {/* AI Report Card */}
              <div className="bg-gray-100 border border-gray-300 rounded-lg p-6">
                <h3 className="font-semibold text-lg text-black mb-2">AI Report</h3>
                <p className="text-sm text-gray-700 mb-4">
                  Generate comprehensive trend analysis with AI insights.
                </p>
                {(() => {
                  const commentCount = extractionStats?.comments_collected || 0
                  const creditEstimate = commentCount > 0 ? estimateCredits(commentCount, 'comments', 'QUICK') : null
                  const estimatedCredits = creditEstimate ? getExactCreditEstimate('QUICK', creditEstimate.bucket) : CREDIT_TIERS.QUICK.credits
                  const isLargeDataset = creditEstimate?.bucket === 'LARGE'
                  const isDatasetExceeded = creditEstimate?.bucket === 'EXCEEDED'
                  const canGenerate = extractedVideos.length > 0 && 
                    !isZeroCredits(credits) && 
                    hasEnoughCredits(credits, 'QUICK', isLargeDataset)
                  
                  return (
                    <>
                      <Button
                        onClick={handleGenerateReport}
                        disabled={!canGenerate || isGenerating || !!reportHtml}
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
                            Generate Trend Report
                          </>
                        )}
                      </Button>
                      {/* Exact credits display */}
                      {extractionStats && commentCount > 0 && (
                        <div className="mt-2 text-xs text-gray-600">
                          {isDatasetExceeded ? (
                            <>This report will use {CREDIT_TIERS.QUICK.credits + 10} credits (random 2,000 comment sample)</>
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
                      {isLargeDataset && extractionStats && (
                        <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                          <div className="font-medium mb-1">⚠️ Large dataset detected ({commentCount.toLocaleString()} comments)</div>
                          <div>This will cost 10 extra credits. Total: {estimatedCredits} credits</div>
                        </div>
                      )}
                      {/* Dataset exceeded warning */}
                      {isDatasetExceeded && extractionStats && (
                        <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                          <div className="font-medium mb-1">⚠️ Dataset too large ({commentCount.toLocaleString()} comments)</div>
                          <div>Report will use a random sample of 2,000 comments. Use CSV download to analyze all {commentCount.toLocaleString()} comments.</div>
                        </div>
                      )}
                      {getLowCreditWarning(credits, 'QUICK') && (
                        <div className={cn(
                          "mt-2 text-xs",
                          credits === 0 || (estimatedCredits !== null && credits < estimatedCredits)
                            ? "text-red-600"
                            : "text-yellow-600"
                        )}>
                          {getLowCreditWarning(credits, 'QUICK')}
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
                      {isLowCredits(credits) && !isZeroCredits(credits) && canGenerate && (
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
                  )
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 5: Paid Report Generation (or Step 4 if API key is saved, shows during generation) */}
      {isGenerating && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 4 : 5}
            </div>
            <h2 className="text-2xl font-semibold text-black">Generating Report</h2>
          </div>
          <div className="ml-12">
            <div className="bg-blue-100 border border-blue-300 rounded-lg p-4 flex items-center gap-2">
              <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
              <span className="text-blue-800 font-medium">
                Generating AI trend report... This may take a moment.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Step 6: Report Download (or Step 5 if API key is saved, after generation) - OLD, REPLACED BY ReportPreview */}
      {false && reportHtml && !isGenerating && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 5 : 6}
            </div>
            <h2 className="text-2xl font-semibold text-black">Report Ready</h2>
          </div>

          <div className="ml-12">
            <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2 mb-4">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <span className="text-green-800 font-medium">
                Report generated successfully!
              </span>
            </div>
            <Button
              onClick={handleDownloadReport}
              className="bg-green-500 hover:bg-green-600 text-white"
            >
              <Download className="w-4 h-4 mr-2" />
              Download HTML Report
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

