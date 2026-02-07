import { useState, useEffect } from 'react'
import { Dna, Download, Rocket, CheckCircle, Loader2, Eye, EyeOff, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlDocument } from '@/lib/utils'
import { marked } from 'marked'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, ReportType, estimateCredits, getExactCreditEstimate, formatCreditsUsed, DataSizeBucket } from '@/lib/credits'
import { 
  extractYouTubeContentDNAData,
  generateYouTubeContentDNAReport,
  verifyToken,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  getGoogleMapsApiKey,
  getYouTubeApiKey,
  hasGoogleApiKey,
  type YouTubeChannelVideo,
  type YouTubeContentDNADataResponse,
  type YouTubeContentDNAResponse,
  type YouTubeComment
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { contentDNAConfig } from '@/lib/reportPreviewConfigs'
import { generateContentDNAPreview, type PreviewJson } from '@/lib/previewUtils'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isFreeExtractionLimitReached, isFreeReportLimitReached } from '@/lib/tiers'

export function ContentDNAMapper() {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  
  // Output mode selection
  const [selectedOutputMode, setSelectedOutputMode] = useState<'DIY' | 'AI' | null>(null)
  
  // Step 2: Google API Key (same for YouTube and Maps)
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>('')
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true) // Default ON
  const [fullApiKeyForUse, setFullApiKeyForUse] = useState<string>('') // Full key for API calls
  
  // Step 3: Inputs
  const [channelUrl, setChannelUrl] = useState('')
  const [videoSampleSize, setVideoSampleSize] = useState('50')
  const [includeShorts, setIncludeShorts] = useState(false)
  const [includeComments, setIncludeComments] = useState(false)
  const [commentsPerVideo, setCommentsPerVideo] = useState('50')
  const [commentSort, setCommentSort] = useState<'relevance' | 'time'>('relevance')
  
  // Step 4: Extracted data
  const [channelInfo, setChannelInfo] = useState<{
    channel_name: string
    channel_id: string
    subscribers: number
    total_views: number
    video_count: number
  } | null>(null)
  const [extractedVideos, setExtractedVideos] = useState<YouTubeChannelVideo[]>([])
  const [extractedComments, setExtractedComments] = useState<YouTubeComment[]>([])
  const [extractionStats, setExtractionStats] = useState<{
    videos_fetched: number
    shorts_included: boolean
    shorts_count?: number
    comments_fetched: number
  } | null>(null)
  
  // Report preview state
  const [reportStatus, setReportStatus] = useState<'extracted' | 'preview' | 'full'>('extracted')
  const [previewJson, setPreviewJson] = useState<PreviewJson | null>(null)
  // ReportPreview manages its own confirmation modal + accordion state
  
  // Step 6: Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [reportResponse, setReportResponse] = useState<YouTubeContentDNAResponse | null>(null)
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

  // Calculate credits needed for AI report - STANDARD (15) without comments, DEEP (20) with comments
  const getReportType = (): ReportType => {
    return includeComments ? 'DEEP' : 'STANDARD'
  }

  const getCreditsNeeded = (): number => {
    return CREDIT_TIERS[getReportType()].credits
  }

  const handleExtract = async () => {
    console.log('🔍 [Content DNA Mapper] Extract button clicked')
    console.log('🔍 [Content DNA Mapper] State:', {
      hasToken: !!token,
      hasApiKey: !!youtubeApiKey.trim(),
      hasChannelUrl: !!channelUrl.trim(),
      videoSampleSize,
      includeShorts,
      includeComments,
    })

    if (!token) {
      console.error('❌ [Content DNA Mapper] No token')
      setError('Please log in first')
      return
    }

    // Use saved key if available, otherwise use user-entered key
    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    
    if (!apiKeyToUse) {
      console.error('❌ [Content DNA Mapper] No API key')
      setError('Please enter a Google API key (used for both YouTube and Maps)')
      return
    }

    if (!channelUrl.trim()) {
      console.error('❌ [Content DNA Mapper] No channel URL')
      setError('Please enter a channel URL or handle')
      return
    }

    console.log('✅ [Content DNA Mapper] Validation passed, starting extraction...')
    setError(null)
    setIsExtracting(true)
    
    // Clear old data when starting a new extraction
    setExtractedVideos([])
    setExtractedComments([])
    setExtractionStats(null)
    setChannelInfo(null)
    setPreviewJson(null)
    setReportStatus('extracted')
    setReportHtml(null)
    setReportResponse(null)
    setCreditBreakdown(null)

    try {
      // Save key if user provided a new one and wants to save it
      if (!hasSavedKey && youtubeApiKey.trim() && saveKeyToAccount) {
        try {
          // Save to both endpoints since it's the same key
          await Promise.all([
            saveGoogleMapsApiKey(token, youtubeApiKey.trim()),
            saveYouTubeApiKey(token, youtubeApiKey.trim()),
          ])
          await refreshApiKeyStatus()
        } catch (saveErr) {
          console.error('Failed to save API key:', saveErr)
          // Continue with extraction even if save fails
        }
      }

      console.log('🚀 [Content DNA Mapper] Calling extractYouTubeContentDNAData...')
      const response = await extractYouTubeContentDNAData(
        token,
        apiKeyToUse,
        channelUrl.trim(),
        parseInt(videoSampleSize, 10),
        includeShorts,
        includeComments,
        includeComments ? parseInt(commentsPerVideo, 10) : undefined,
        includeComments ? commentSort : undefined
      )
      
      console.log('✅ [Content DNA Mapper] Extraction successful:', {
        videos: response.videos_data?.length || 0,
        comments: response.comments_data?.length || 0,
        channel: response.channel_info?.channel_name,
        responseKeys: Object.keys(response),
        hasVideosData: !!response.videos_data,
        hasCsvData: !!(response as any).csv_data,
        videosDataLength: response.videos_data?.length,
        csvDataLength: (response as any).csv_data?.length,
        fullResponse: response
      })
      
      // Handle different response structures - check multiple possible fields
      const videos = response.videos_data 
        || (response as any).videos 
        || (response as any).csv_data 
        || (response as any).videos_csv_data
        || []
      
      console.log('🔍 [Content DNA Mapper] Videos extracted:', {
        videosArrayLength: videos.length,
        firstVideo: videos[0],
        videosSource: response.videos_data ? 'videos_data' : (response as any).csv_data ? 'csv_data' : (response as any).videos ? 'videos' : 'none'
      })
      // Try multiple possible field names for comments
      const comments = response.comments_data || 
                       (response as any).comments_csv_data || 
                       (response as any).comments || 
                       (response as any).commentsData ||
                       []
      
      console.log('✅ [Content DNA Mapper] Comments extraction check:', {
        comments_data: response.comments_data?.length || 0,
        comments_csv_data: (response as any).comments_csv_data?.length || 0,
        comments: (response as any).comments?.length || 0,
        commentsData: (response as any).commentsData?.length || 0,
        finalCommentsCount: comments.length,
        includeCommentsRequested: includeComments,
        statsCommentsFetched: response.stats?.comments_fetched || 0,
      })
      const channelInfo = response.channel_info || null
      
      // Count shorts from videos (videos with duration <= 60 seconds or isShort flag)
      const shortsCount = videos.filter((v: any) => {
        const duration = v?.Duration || v?.duration || v?.video_duration || 0
        const isShort = v?.isShort || v?.is_short || v?.Is_Short || false
        return isShort || (typeof duration === 'number' && duration > 0 && duration <= 60)
      }).length
      
      const stats = response.stats || {
        videos_fetched: videos.length,
        shorts_included: includeShorts,
        shorts_count: shortsCount,
        comments_fetched: comments.length || (response.stats?.comments_fetched || 0)
      }
      
      // If stats has comments_fetched but comments array is empty, try to get comments from other fields
      const actualComments = comments.length > 0 
        ? comments 
        : (response.stats?.comments_fetched > 0 && (response as any).comments) 
          ? (response as any).comments 
          : []
      
      console.log('✅ [Content DNA Mapper] Setting state:', {
        videosCount: videos.length,
        commentsCount: actualComments.length,
        commentsFetched: stats.comments_fetched,
        shortsCount: shortsCount,
        hasChannelInfo: !!channelInfo,
        hasStats: !!stats,
        stats: stats,
        responseKeys: Object.keys(response),
        videosArray: videos.slice(0, 2), // First 2 videos for debugging
        actualCommentsArray: actualComments.slice(0, 2), // First 2 comments for debugging
        includeComments: includeComments, // Make sure this is preserved
      })
      
      setChannelInfo(channelInfo)
      setExtractedVideos(videos)
      setExtractedComments(actualComments)
      console.log('✅ [Content DNA Mapper] State set - extractedComments.length:', actualComments.length)
      setExtractionStats({
        ...stats,
        shorts_count: shortsCount
      })
      
      // Verify state was set correctly
      setTimeout(() => {
        console.log('🔍 [Content DNA Mapper] State after setting:', {
          extractedVideosLength: videos.length,
          extractionStatsVideosFetched: stats.videos_fetched
        })
      }, 100)
      
      // Generate preview
      const preview = generateContentDNAPreview(videos)
      setPreviewJson(preview)
      setReportStatus('extracted')

      // Force a re-render check
      console.log('✅ [Content DNA Mapper] State updated. Can generate report:', {
        hasStats: !!stats,
        credits,
        creditsNeeded: getCreditsNeeded(),
        canGenerate: stats && credits >= getCreditsNeeded()
      })
    } catch (err) {
      console.error('❌ [Content DNA Mapper] Extraction failed:', err)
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

  const confirmGenerateReport = async () => {
    console.log('🧬 [Content DNA Mapper] Generate Report clicked')
    console.log('🧬 [Content DNA Mapper] State:', {
      hasToken: !!token,
      hasExtractionStats: !!extractionStats,
      credits,
      creditsNeeded: getCreditsNeeded(),
      canGenerate: canGenerateReport
    })

    if (!token) {
      console.error('❌ [Content DNA Mapper] No token')
      setError('Please log in first')
      return
    }

    if (!extractionStats) {
      console.error('❌ [Content DNA Mapper] No extraction stats')
      setError('Please extract data first.')
      return
    }

    if (!hasEnoughCredits(credits, getReportType())) {
      console.error('❌ [Content DNA Mapper] Insufficient credits')
      setError(`Insufficient credits. Need ${getCreditsNeeded()} credits (you have ${credits}).`)
      return
    }

    console.log('✅ [Content DNA Mapper] Validation passed, generating report...')
    setError(null)
    setIsGenerating(true)

    // Use saved key if available, otherwise use user-entered key
    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()

    try {
      const response = await generateYouTubeContentDNAReport({
        token,
        api_key: apiKeyToUse,
        channel_input: channelUrl.trim(),
        video_sample_size: parseInt(videoSampleSize, 10),
        include_shorts: includeShorts,
        include_comments: includeComments,
        comments_per_video: includeComments ? parseInt(commentsPerVideo, 10) : undefined,
        comment_sort: includeComments ? commentSort : undefined,
        report_type: includeComments ? 'DEEP' : 'STANDARD', // DEEP (20) with comments, STANDARD (15) without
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
        `BlitzResearch YouTube Content DNA Report`,
        {
          badgeTitle: '🧬 YOUTUBE CONTENT DNA REPORT',
          rows: [
            { label: 'Channel', value: channelUrl.trim() || '—' },
            { label: 'Videos Analyzed', value: String(response.stats?.videos_analyzed ?? extractionStats?.videos_fetched ?? extractedVideos.length) },
            { label: 'Comments', value: includeComments ? String((response.stats?.comments_analyzed ?? extractionStats?.comments_fetched ?? 0).toLocaleString()) : 'Not included' },
            { label: 'Report Type', value: includeComments ? 'DEEP' : 'STANDARD' },
          ],
          footerText: 'Professional creator strategy report generated using BlitzResearch',
        }
      )
      setReportHtml(html)
      setCredits(response.credits_remaining)
      setReportStatus('full')
    } catch (err) {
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

  const handleDownloadVideosCSV = () => {
    console.log('📥 [Content DNA Mapper] Download Videos CSV clicked')
    console.log('📥 [Content DNA Mapper] State:', {
      hasExtractionStats: !!extractionStats,
      videosCount: (extractedVideos || []).length,
      videosFetched: extractionStats?.videos_fetched,
      extractedVideos: extractedVideos,
      extractedVideosLength: extractedVideos?.length
    })

    if (!extractionStats) {
      console.error('❌ [Content DNA Mapper] No extraction stats')
      setError('Please extract data first.')
      return
    }
    
    const videosToDownload = extractedVideos || []
    if (videosToDownload.length === 0) {
      // Check if videos were fetched but not in array (similar to comments issue)
      if (extractionStats.videos_fetched > 0) {
        console.error('❌ [Content DNA Mapper] Videos fetched but not in array', {
          videosFetched: extractionStats.videos_fetched,
          extractedVideosLength: extractedVideos?.length
        })
        setError(`Videos were fetched (${extractionStats.videos_fetched}) but are not available for download. Please try extracting again or contact support.`)
      } else {
        console.error('❌ [Content DNA Mapper] No videos to download')
        console.error('❌ [Content DNA Mapper] extractionStats:', extractionStats)
        setError('No videos available to download. The extraction returned 0 videos.')
      }
      return
    }

    try {
      console.log('✅ [Content DNA Mapper] Starting CSV download...')
      console.log('✅ [Content DNA Mapper] Videos to download:', extractedVideos.length)
      
      if (!extractedVideos || extractedVideos.length === 0) {
        console.error('❌ [Content DNA Mapper] No videos in extractedVideos array')
        setError('No videos available to download.')
        return
      }

      const headers = ['Video_Title', 'Video_ID', 'Published_Date', 'Views', 'Likes', 'Comments', 'Duration', 'Is_Short', 'Video_URL']
      const rows = videosToDownload.map(v => {
        if (!v) {
          console.warn('⚠️ [Content DNA Mapper] Null video entry found')
          return null
        }
        return [
          v.Video_Title || '',
          v.Video_ID || '',
          v.Published_Date || '',
          v.Views || 0,
          v.Likes || 0,
          v.Comments || 0,
          v.Duration || '',
          v.Is_Short ? 'Yes' : 'No',
          v.Video_URL || '',
        ]
      }).filter(row => row !== null)

      if (rows.length === 0) {
        console.error('❌ [Content DNA Mapper] No valid rows to download')
        setError('No valid video data to download.')
        return
      }

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n')

      console.log('✅ [Content DNA Mapper] CSV content generated, length:', csvContent.length)

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `content_dna_videos_${channelInfo?.channel_name?.replace(/[^a-z0-9]/gi, '_') || 'channel'}_${Date.now()}.csv`
      document.body.appendChild(a)
      console.log('✅ [Content DNA Mapper] Triggering download...')
      a.click()
      setTimeout(() => {
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
        console.log('✅ [Content DNA Mapper] Download cleanup complete')
      }, 100)
    } catch (err) {
      console.error('❌ [Content DNA Mapper] CSV download error:', err)
      setError(`Failed to download videos CSV: ${err instanceof Error ? err.message : 'Unknown error'}`)
    }
  }

  const handleDownloadCommentsCSV = () => {
    // Use comments from report if available, otherwise use comments from extraction
    let commentsData: Array<{
      Comment_Text: string
      Likes: number
      Video_Title: string
      Video_URL: string
    }> = []

    if (reportResponse && reportResponse.comments_csv_data && reportResponse.comments_csv_data.length > 0) {
      commentsData = reportResponse.comments_csv_data.map(comment => ({
        Comment_Text: comment.Comment_Text,
        Likes: comment.Likes,
        Video_Title: comment.Video_Title,
        Video_URL: comment.Video_URL || `https://youtube.com/watch?v=${comment.Video_ID}`,
      }))
    } else if ((extractedComments || []).length > 0) {
      commentsData = extractedComments.map(comment => ({
        Comment_Text: comment.Comment_Text,
        Likes: comment.Likes,
        Video_Title: comment.Video_Title,
        Video_URL: comment.Video_URL || `https://youtube.com/watch?v=${comment.Video_ID}`,
      }))
    } else if (extractionStats && extractionStats.comments_fetched > 0) {
      // Comments were fetched but not in extractedComments array - backend might not return them in free extraction
      setError(`Comments were fetched (${extractionStats.comments_fetched}) but are not available for download until you generate the full report. Please generate the report first to download comments CSV.`)
      return
    } else {
      setError('No comments available to download. Please extract data with comments enabled first.')
      return
    }

    try {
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
      a.download = `content_dna_comments_${channelInfo?.channel_name?.replace(/[^a-z0-9]/gi, '_') || 'channel'}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError('Failed to download comments CSV. Please try again.')
    }
  }

  const handleDownloadReport = () => {
    if (!reportResponse) {
      setError('No report available to download. Please generate the report first.')
      return
    }

    try {
      // Convert markdown to HTML if needed
      let htmlContent = reportResponse.report
      const isAlreadyHtml = htmlContent.trim().startsWith('<!DOCTYPE') || htmlContent.trim().startsWith('<html')
      
      if (!isAlreadyHtml) {
        const markdownHtml = marked.parse(htmlContent, {
          breaks: true,
          gfm: true,
        }) as string
        
        htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>BlitzResearch Content DNA Report - ${channelInfo?.channel_name || 'Channel'}</title>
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
            <h3 style="margin: 0 0 15px 0; color: #2c3e50; border: none;">🧬 CONTENT DNA MAPPER REPORT</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; text-align: left;">
                <div><strong>Channel:</strong> ${channelInfo?.channel_name || 'N/A'}</div>
                <div><strong>Videos Analyzed:</strong> ${reportResponse.stats.videos_analyzed}</div>
                <div><strong>Comments Analyzed:</strong> ${reportResponse.stats.comments_analyzed}</div>
                <div><strong>Generated:</strong> ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                <div style="grid-column: 1 / -1; text-align: center; margin-top: 10px; padding-top: 15px; border-top: 1px solid #dee2e6;"><strong>Powered by BlitzResearch Systems</strong></div>
            </div>
        </div>
        ${markdownHtml}
        <div class="footer">
            <p><strong>Professional content DNA analysis report generated using BlitzResearch</strong> | Decoding channel success patterns</p>
        </div>
    </div>
</body>
</html>`
      }

      const blob = new Blob([htmlContent], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `content_dna_${channelInfo?.channel_name?.replace(/[^a-z0-9]/gi, '_') || 'channel'}_report.html`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError('Failed to download report. Please try again.')
    }
  }

  // Get preview data (first 10 rows)
  const previewVideos = (extractedVideos || []).slice(0, 10)
  // Show comments preview if we have comments OR if stats say comments were fetched
  const extractedCommentsCount = (extractedComments || []).length
  const commentsFetchedCount = extractionStats?.comments_fetched || 0
  const hasComments = extractedCommentsCount > 0 || commentsFetchedCount > 0
  const previewComments = (extractedComments || []).slice(0, 10)
  
  // If we have stats saying comments were fetched but no comments array, show a message
  const commentsNotInPreview = commentsFetchedCount > 0 && extractedCommentsCount === 0
  
  // Debug logging
  if (hasComments) {
    console.log('🔍 [Content DNA] Comments state:', {
      extractedCommentsCount,
      commentsFetchedCount,
      hasComments,
      commentsNotInPreview,
      previewCommentsLength: previewComments.length,
      firstComment: previewComments[0],
      firstCommentKeys: previewComments[0] ? Object.keys(previewComments[0]) : [],
      extractedCommentsSample: (extractedComments || []).slice(0, 2)
    })
  }

  // For FREE tier: check if AI report limit is reached
  const freeExtractionLimitReached = isFreeExtractionLimitReached(userPlan)
  const freeReportLimitReached = isFreeReportLimitReached(userPlan)
  
  const canGenerateReport = extractionStats &&
    hasEnoughCredits(credits, getReportType()) &&
    !isZeroCredits(credits) &&
    !freeReportLimitReached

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
                detail: { mainNav: 'YouTube', nestedNav: 'Format Miner', prefillData: { creator_url: channelUrl, mode: 'creator' } }
              }))
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm"
          >
            Go to Format Miner
          </Button>
          <Button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('blitz:navigate', {
                detail: { mainNav: 'YouTube', nestedNav: 'Audience Signal Miner' }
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
            <Dna className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Content DNA Mapper</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Decode what makes a YouTube channel work — formats, cadence, topics, winners, and audience signals.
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
            Decode what makes a YouTube channel work — formats, cadence, topics, winners, and audience signals.
          </p>

          {/* Chips */}
          <div className="flex flex-wrap gap-2">
            {['Growth', 'Content Strategy', 'Creator Partnerships', 'Competitor Teardown'].map((chip) => (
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

      {/* Step 3: Input Form (or Step 2 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {hasSavedKey ? 2 : 3}
          </div>
          <h2 className="text-2xl font-semibold text-black">Input Form</h2>
        </div>

        <div className="ml-12 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Channel URL */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-black">Channel URL or Handle *</label>
              <Input
                type="text"
                placeholder="https://www.youtube.com/@mkbhd or @mkbhd or channel URL"
                value={channelUrl}
                onChange={(e) => setChannelUrl(e.target.value)}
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
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  console.log('🔍 [Content DNA Mapper] Button clicked directly')
                  console.log('🔍 [Content DNA Mapper] Button state:', {
                    isExtracting,
                    hasApiKey: hasSavedKey || !!youtubeApiKey.trim(),
                    hasChannelUrl: !!channelUrl.trim(),
                    disabled: isExtracting || !youtubeApiKey.trim() || !channelUrl.trim()
                  })
                  handleExtract()
                }}
                disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim()) || !channelUrl.trim() || freeExtractionLimitReached}
                className="bg-red-500 hover:bg-red-600 text-white px-6 py-6 disabled:opacity-50 disabled:cursor-not-allowed"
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
              {(isExtracting || (!hasSavedKey && !youtubeApiKey.trim()) || !channelUrl.trim()) && (
                <p className="text-xs text-gray-500 mt-1">
                  {!hasSavedKey && !youtubeApiKey.trim() && '⚠️ Enter Google API key'}
                  {!channelUrl.trim() && ' ⚠️ Enter channel URL'}
                  {isExtracting && ' ⏳ Extracting...'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Step 4: Data Preview (or Step 3 if API key is saved, only after extraction) */}
      {extractionStats && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 3 : 4}
            </div>
            <h2 className="text-2xl font-semibold text-black">Data Preview</h2>
          </div>

          <div className="ml-12 space-y-6">
            {/* Summary Statistics */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {channelInfo && (
                <>
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Subscribers</div>
                    <div className="text-2xl font-bold text-black">{channelInfo.subscribers.toLocaleString()}</div>
                  </div>
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Total Views</div>
                    <div className="text-2xl font-bold text-black">{channelInfo.total_views.toLocaleString()}</div>
                  </div>
                </>
              )}
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Videos Fetched</div>
                <div className="text-2xl font-bold text-black">{extractionStats.videos_fetched}</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Shorts Included</div>
                <div className="text-2xl font-bold text-black">
                  {extractionStats.shorts_count !== undefined 
                    ? extractionStats.shorts_count 
                    : extractionStats.shorts_included ? 'Yes' : 'No'}
                </div>
                {extractionStats.shorts_count !== undefined && (
                  <div className="text-xs text-gray-500">shorts found</div>
                )}
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Comments Fetched</div>
                <div className="text-2xl font-bold text-black">{extractionStats.comments_fetched}</div>
              </div>
            </div>

            {/* Success Message */}
            <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <span className="text-green-800 font-medium">
                {channelInfo 
                  ? `Extracted Channel "${channelInfo.channel_name}" + ${extractionStats.videos_fetched} videos`
                  : `Extracted ${extractionStats.videos_fetched} videos`}
                {extractionStats.comments_fetched > 0 && ` + ${extractionStats.comments_fetched} comments`}
              </span>
            </div>

            {/* Videos Preview Table */}
            {(extractedVideos || []).length > 0 && (
              <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
                <div className="p-4 border-b border-gray-300 bg-gray-50">
                  <h3 className="font-semibold text-black">Videos Preview (first 10 rows)</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 border-b border-gray-300">
                      <tr>
                        <th className="px-4 py-3 text-left text-sm font-semibold text-black">Title</th>
                        <th className="px-4 py-3 text-left text-sm font-semibold text-black">Views</th>
                        <th className="px-4 py-3 text-left text-sm font-semibold text-black">Likes</th>
                        <th className="px-4 py-3 text-left text-sm font-semibold text-black">Is Short</th>
                        <th className="px-4 py-3 text-left text-sm font-semibold text-black">Published</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewVideos.map((video, idx) => {
                        // Handle different field name variations
                        const views = video.Views || video.views || video.view_count || 0
                        const likes = video.Likes || video.likes || video.like_count || 0
                        const title = video.Video_Title || video.Title || video.title || video.video_title || 'N/A'
                        const isShort = video.Is_Short || video.is_short || video.IsShort || false
                        const publishedDate = video.Published_Date || video.published_date || video.Published || video.published || 'N/A'
                        
                        return (
                          <tr key={idx} className="border-b border-gray-200">
                            <td className="px-4 py-3 text-sm text-gray-700 max-w-xs truncate">{title}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{typeof views === 'number' ? views.toLocaleString() : views || '0'}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{typeof likes === 'number' ? likes.toLocaleString() : likes || '0'}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{isShort ? 'Yes' : 'No'}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{publishedDate}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Comments Preview Table (only if comments enabled and available) */}
            {hasComments && (
              <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
                <div className="p-4 border-b border-gray-300 bg-gray-50">
                  <h3 className="font-semibold text-black">Comments Preview</h3>
                </div>
                {commentsNotInPreview ? (
                  <div className="p-4 text-center text-gray-600">
                    <p className="text-sm font-medium">
                      {extractionStats.comments_fetched.toLocaleString()} comments were extracted
                    </p>
                    <p className="text-xs text-gray-500 mt-2">
                      Comments are not shown in the free preview. Generate the full report to view and download all {extractionStats.comments_fetched.toLocaleString()} comments.
                    </p>
                  </div>
                ) : previewComments.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50 border-b border-gray-300">
                        <tr>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Comment</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Likes</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Video</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewComments.map((comment, idx) => {
                          // Handle different field name variations
                          const commentText = comment.Comment_Text || comment.comment_text || comment.Comment || comment.comment || comment.text || comment.Text || 'N/A'
                          const likes = comment.Likes || comment.likes || comment.like_count || comment.Like_Count || 0
                          const videoTitle = comment.Video_Title || comment.video_title || comment.Video || comment.video || comment.title || comment.Title || 'N/A'
                          
                          return (
                            <tr key={idx} className="border-b border-gray-200">
                              <td className="px-4 py-3 text-sm text-gray-700 max-w-md truncate">{commentText}</td>
                              <td className="px-4 py-3 text-sm text-gray-700">{typeof likes === 'number' ? likes.toLocaleString() : likes || '0'}</td>
                              <td className="px-4 py-3 text-sm text-gray-700 max-w-xs truncate">{videoTitle}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 text-center text-gray-500">
                    <p className="text-sm">No comments preview available</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Debug: Show includeComments state */}
      {extractionStats && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
          <p className="text-sm font-semibold mb-2">🔍 Debug Info:</p>
          <ul className="text-xs space-y-1">
            <li>includeComments = <strong className="text-blue-600">{String(includeComments)}</strong></li>
            <li>extractedComments.length = <strong className="text-blue-600">{extractedComments.length}</strong></li>
            <li>extractionStats.comments_fetched = <strong className="text-blue-600">{extractionStats?.comments_fetched || 0}</strong></li>
            <li>hasReportResponse = <strong className="text-blue-600">{String(!!reportResponse)}</strong></li>
            <li>reportResponse.comments_csv_data = <strong className="text-blue-600">{reportResponse && (reportResponse as any).comments_csv_data ? (reportResponse as any).comments_csv_data.length : 0}</strong></li>
            <li className="font-bold text-red-600">Will show comments button = {String(includeComments)}</li>
          </ul>
        </div>
      )}

      {/* TEST: Always show comments button if includeComments is true */}
      {extractionStats && includeComments && (
        <div className="bg-green-50 border-2 border-green-500 rounded-lg p-4 mb-4">
          <p className="text-sm font-bold text-green-800 mb-2">✅ TEST: Comments button should appear here:</p>
          <Button
            onClick={handleDownloadCommentsCSV}
            size="sm"
            className="bg-green-600 hover:bg-green-700 text-white"
            disabled={
              extractedComments.length === 0 && 
              (extractionStats?.comments_fetched || 0) === 0 && 
              (!reportResponse || !(reportResponse as any).comments_csv_data || (reportResponse as any).comments_csv_data.length === 0)
            }
          >
            <Download className="w-4 h-4 mr-2" />
            TEST: Download comments CSV
          </Button>
          <p className="text-xs mt-2">
            includeComments={String(includeComments)}, 
            extractedComments={extractedComments.length}, 
            commentsFetched={extractionStats?.comments_fetched || 0}
          </p>
        </div>
      )}

      {/* Report Preview */}
      {extractionStats && previewJson && (
        <ReportPreview
          extractedCount={extractionStats.videos_fetched}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadVideosCSV}
          downloadCsvLabel="Download videos CSV"
          extraCsvActions={includeComments ? (
            <Button
              onClick={handleDownloadCommentsCSV}
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              disabled={
                extractedComments.length === 0 && 
                (extractionStats?.comments_fetched || 0) === 0 && 
                (!reportResponse || !(reportResponse as any).comments_csv_data || (reportResponse as any).comments_csv_data.length === 0)
              }
            >
              <Download className="w-4 h-4 mr-2" />
              Download comments CSV
            </Button>
          ) : null}
          onGenerateReport={confirmGenerateReport}
          error={error}
          onDownloadPDF={() => {
            if (reportHtml) {
              const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8;' })
              const link = document.createElement('a')
              const url = URL.createObjectURL(blob)
              link.setAttribute('href', url)
              link.setAttribute('download', `content_dna_report_${channelInfo?.channel_name?.replace(/[^a-z0-9]/gi, '_') || 'channel'}.html`)
              link.style.visibility = 'hidden'
              document.body.appendChild(link)
              link.click()
              document.body.removeChild(link)
            }
          }}
          credits={credits}
          estimatedCredits={getCreditsNeeded()}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport && !freeReportLimitReached}
          toolConfig={contentDNAConfig}
        />
      )}

      {/* Step 5: Output Options (or Step 4 if API key is saved, only after extraction) - OLD, REPLACED BY ReportPreview */}
      {false && extractionStats && (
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* DIY Analysis Card */}
              <div
                className={cn(
                  "relative rounded-lg p-6 transition-all",
                  // Selected state
                  selectedOutputMode === 'DIY'
                    ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                    : // Available but not selected
                    extractionStats && (extractedVideos || []).length > 0
                    ? "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30"
                    : // Disabled state
                    "bg-gray-100 border border-dashed border-gray-300 opacity-60"
                )}
              >
                {/* Left accent bar for selected state */}
                {selectedOutputMode === 'DIY' && (
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
                )}
                
                {/* Coming Soon badge for disabled */}
                {(!extractionStats || (extractedVideos || []).length === 0) && (
                  <div className="absolute top-3 right-3">
                    <span className="bg-purple-500/20 text-white border border-purple-500/30 text-xs px-2 py-0.5 rounded-full font-medium">
                      Coming Soon
                    </span>
                  </div>
                )}
                
                <h3 className={cn(
                  "font-semibold text-lg mb-2",
                  selectedOutputMode === 'DIY'
                    ? "text-black font-bold"
                    : extractionStats && (extractedVideos || []).length > 0
                    ? "text-black"
                    : "text-gray-500"
                )}>
                  DIY Analysis
                </h3>
                <p className={cn(
                  "text-sm mb-4",
                  selectedOutputMode === 'DIY'
                    ? "text-gray-900"
                    : extractionStats && (extractedVideos || []).length > 0
                    ? "text-gray-700"
                    : "text-gray-400"
                )}>
                  Download extracted data for your own analysis.
                </p>
                <div className="space-y-2">
                  <Button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setSelectedOutputMode('DIY')
                      handleDownloadVideosCSV()
                    }}
                    disabled={!extractionStats || (extractedVideos || []).length === 0}
                    className={cn(
                      "w-full",
                      extractionStats && (extractedVideos || []).length > 0
                        ? "bg-green-500 hover:bg-green-600 text-white"
                        : "bg-gray-300 text-gray-500 cursor-not-allowed"
                    )}
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Videos CSV
                  </Button>
                  {includeComments && (extractedComments || []).length > 0 && (
                    <Button
                      onClick={handleDownloadCommentsCSV}
                      className="w-full bg-blue-500 hover:bg-blue-600 text-white"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download Comments CSV
                    </Button>
                  )}
                  <div className={cn(
                    "text-xs text-center font-medium",
                    selectedOutputMode === 'DIY'
                      ? "text-black"
                      : extractionStats && (extractedVideos || []).length > 0
                      ? "text-gray-600"
                      : "text-gray-400"
                  )}>
                    FREE
                  </div>
                </div>
              </div>

              {/* AI Report Card */}
              <div
                className={cn(
                  "relative rounded-lg p-6 transition-all",
                  // Selected state
                  selectedOutputMode === 'AI'
                    ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                    : // Available but not selected
                    canGenerateReport && !isGenerating
                    ? "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30"
                    : // Disabled state
                    "bg-gray-100 border border-dashed border-gray-300 opacity-60"
                )}
              >
                {/* Left accent bar for selected state */}
                {selectedOutputMode === 'AI' && (
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
                )}
                
                {/* Coming Soon badge for disabled */}
                {(!canGenerateReport || isGenerating) && !reportHtml && (
                  <div className="absolute top-3 right-3">
                    <span className="bg-purple-500/20 text-white border border-purple-500/30 text-xs px-2 py-0.5 rounded-full font-medium">
                      {isGenerating ? 'Generating...' : 'Coming Soon'}
                    </span>
                  </div>
                )}
                
                <h3 className={cn(
                  "font-semibold text-lg mb-2",
                  selectedOutputMode === 'AI'
                    ? "text-black font-bold"
                    : canGenerateReport && !isGenerating
                    ? "text-black"
                    : "text-gray-500"
                )}>
                  AI DNA Report
                </h3>
                <p className={cn(
                  "text-sm mb-4",
                  selectedOutputMode === 'AI'
                    ? "text-gray-900"
                    : canGenerateReport && !isGenerating
                    ? "text-gray-700"
                    : "text-gray-400"
                )}>
                  Generate structured report with AI insights.
                </p>
                
                {!reportHtml ? (
                  <>
                    <Button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        if (canGenerateReport && !isGenerating) {
                          setSelectedOutputMode('AI')
                          confirmGenerateReport()
                        }
                      }}
                      disabled={!canGenerateReport || isGenerating || isZeroCredits(credits)}
                      className={cn(
                        "w-full",
                        canGenerateReport && !isGenerating && !isZeroCredits(credits)
                          ? "bg-red-500 hover:bg-red-600 text-white"
                          : "bg-gray-300 text-gray-500 cursor-not-allowed"
                      )}
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Generating...
                        </>
                      ) : (
                        <>
                          <Dna className="w-4 h-4 mr-2" />
                          Generate DNA Report
                        </>
                      )}
                    </Button>
                    {/* Exact credits display */}
                    {(() => {
                      const creditEst = extractionStats ? (() => {
                        const reportType = getReportType()
                        if (includeComments && extractionStats.comments_fetched > 0) {
                          return estimateCredits(extractionStats.comments_fetched, 'comments', reportType)
                        }
                        return { bucket: 'SMALL' as DataSizeBucket, credits: CREDIT_TIERS.STANDARD.credits }
                      })() : null
                      const estCredits = creditEst ? getExactCreditEstimate(getReportType(), creditEst.bucket) : null
                      const isLarge = creditEst?.bucket === 'LARGE'
                      const isExceeded = creditEst?.bucket === 'EXCEEDED'
                      
                      return (
                        <>
                          {extractionStats && estCredits !== null && (
                            <div className={cn(
                              "mt-2 text-xs font-medium",
                              selectedOutputMode === 'AI'
                                ? "text-black"
                                : canGenerateReport && !isGenerating
                                ? "text-gray-600"
                                : "text-gray-400"
                            )}>
                              {isExceeded ? (
                                <>This report will use {CREDIT_TIERS[getReportType()].credits + 10} credits (random 2,000 comment sample)</>
                              ) : (
                                <>
                                  This report will use {estCredits} credits
                                  {isLarge && (
                                    <span className="text-amber-600 ml-1">(+10 for large dataset)</span>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                          {/* Large dataset warning */}
                          {isLarge && extractionStats && includeComments && (
                            <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                              <div className="font-medium mb-1">⚠️ Large dataset detected ({extractionStats.comments_fetched.toLocaleString()} comments)</div>
                              <div>This will cost 10 extra credits. Total: {estCredits} credits</div>
                            </div>
                          )}
                          {/* Dataset exceeded warning */}
                          {isExceeded && extractionStats && includeComments && (
                            <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                              <div className="font-medium mb-1">⚠️ Dataset too large ({extractionStats.comments_fetched.toLocaleString()} comments)</div>
                              <div>Report will use a random sample of 2,000 comments. Use CSV download to analyze all {extractionStats.comments_fetched.toLocaleString()} comments.</div>
                            </div>
                          )}
                        </>
                      )
                    })()}
                    {getLowCreditWarning(credits, getReportType()) && extractionStats && (
                      <div className={cn(
                        "mt-2 text-xs",
                        credits === 0 || credits < getCreditsNeeded()
                          ? "text-red-600"
                          : "text-yellow-600"
                      )}>
                        {getLowCreditWarning(credits, getReportType())}
                      </div>
                    )}
                    {!extractionStats && (
                      <div className="mt-2 text-xs text-gray-500">
                        Extraction required before generating report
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
                    {isLowCredits(credits) && !isZeroCredits(credits) && (() => {
                      const creditEst = extractionStats ? (() => {
                        const reportType = getReportType()
                        if (includeComments && extractionStats.comments_fetched > 0) {
                          return estimateCredits(extractionStats.comments_fetched, 'comments', reportType)
                        }
                        return { bucket: 'SMALL' as DataSizeBucket, credits: CREDIT_TIERS.STANDARD.credits }
                      })() : null
                      return hasEnoughCredits(credits, getReportType(), creditEst?.bucket === 'LARGE')
                    })() && (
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
                    onClick={() => {
                      setSelectedOutputMode('AI')
                      handleDownloadReport()
                    }}
                    className="w-full bg-green-500 hover:bg-green-600 text-white"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download HTML Report
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 6: Report Display (or Step 5 if API key is saved, after generation) */}
      {reportHtml && !isGenerating && (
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

