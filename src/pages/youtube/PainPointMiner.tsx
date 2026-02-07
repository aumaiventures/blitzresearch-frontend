import { useState, useEffect } from 'react'
import { MessageSquare, Download, Rocket, CheckCircle, Loader2, Eye, EyeOff, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlDocument } from '@/lib/utils'
import { marked } from 'marked'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, estimateCredits, getExactCreditEstimate, formatCreditsUsed, DataSizeBucket, ReportType } from '@/lib/credits'
import { 
  extractYouTubePainPointMinerData,
  generateYouTubePainPointReport,
  verifyToken,
  saveGoogleMapsApiKey,
  saveYouTubeApiKey,
  getGoogleMapsApiKey,
  getYouTubeApiKey,
  hasGoogleApiKey,
  ApiResponseError,
  type YouTubeVideo,
  type YouTubePainPointMinerResponse
} from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { painPointMinerConfig } from '@/lib/reportPreviewConfigs'
import { generatePainPointPreview, type PreviewJson } from '@/lib/previewUtils'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isFreeExtractionLimitReached, isFreeReportLimitReached } from '@/lib/tiers'

export function PainPointMiner() {
  const { token, credits, setCredits, apiKeyStatus, refreshApiKeyStatus, userPlan } = useAuth()
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showApiKeyInstructions, setShowApiKeyInstructions] = useState(false)
  
  // Step 2: Mode Selection
  const [selectedMode, setSelectedMode] = useState<'topic' | 'video'>(() => {
    const saved = localStorage.getItem('pain_point_miner_mode')
    return (saved === 'topic' || saved === 'video') ? saved : 'topic'
  })
  
  // Step 3: Inputs
  const [topic, setTopic] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [timeframe, setTimeframe] = useState('30')
  const [region, setRegion] = useState('US')
  const [commentVolume, setCommentVolume] = useState('500')
  const hasSavedKey = hasGoogleApiKey(apiKeyStatus)
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [saveKeyToAccount, setSaveKeyToAccount] = useState(true) // Default ON
  const [fullApiKeyForUse, setFullApiKeyForUse] = useState<string>('') // Full key for API calls
  
  // Handle mode change
  const handleModeChange = (mode: 'topic' | 'video') => {
    setSelectedMode(mode)
    localStorage.setItem('pain_point_miner_mode', mode)
    setReportHtml(null) // Clear previous report when mode changes
    setError(null) // Clear any errors
    setExtractedVideos([])
    setExtractedComments([])
    setExtractionStats(null)
  }
  
  // Step 4: Extracted data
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
  // ReportPreview manages its own confirmation modal + accordion state
  
  // Step 6: Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [reportResponse, setReportResponse] = useState<YouTubePainPointMinerResponse | null>(null)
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

  const handleExtract = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    // Use saved key if available, otherwise use user-entered key
    const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()
    
    if (!apiKeyToUse) {
      setError('Please enter a Google API key (used for both YouTube and Maps)')
      return
    }

    // Validation based on mode
    if (selectedMode === 'topic') {
      if (!topic.trim()) {
        setError('Please enter a topic/product name')
        return
      }
      const timeframeNum = parseInt(timeframe, 10)
      if (isNaN(timeframeNum) || timeframeNum < 1 || timeframeNum > 365) {
        setError('Timeframe must be between 1 and 365 days')
        return
      }
    } else if (selectedMode === 'video') {
      if (!videoUrl.trim()) {
        setError('Please enter a YouTube video URL')
        return
      }
      // Validate video URL format
      const videoUrlPattern = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/
      if (!videoUrlPattern.test(videoUrl.trim())) {
        setError('Please enter a valid YouTube video URL (e.g., https://www.youtube.com/watch?v=... or https://youtu.be/...)')
        return
      }
    }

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

      const commentVolumeNum = parseInt(commentVolume, 10)
      const timeframeNum = selectedMode === 'topic' ? parseInt(timeframe, 10) : undefined
      
      // Use the unified extraction endpoint for both modes
      const response = await extractYouTubePainPointMinerData(
        token,
        apiKeyToUse,
        selectedMode,
        selectedMode === 'topic' ? topic.trim() : undefined,
        selectedMode === 'video' ? videoUrl.trim() : undefined,
        commentVolumeNum,
        timeframeNum,
        region
      )

      const normalizeVideo = (v: any): YouTubeVideo => {
        const videoId = String(v?.Video_ID ?? v?.video_id ?? v?.id ?? '').trim()
        const url =
          String(v?.Video_URL ?? v?.video_url ?? v?.url ?? '').trim() ||
          (videoId ? `https://youtube.com/watch?v=${videoId}` : '')

        // Parse numeric fields with more comprehensive fallbacks
        const parseNumber = (val: any, fallback = 0): number => {
          if (val === null || val === undefined) return fallback
          const num = typeof val === 'string' ? parseFloat(val.replace(/[^\d.-]/g, '')) : Number(val)
          return Number.isFinite(num) && num >= 0 ? num : fallback
        }

        // Check for Views with many variations
        const views = parseNumber(
          v?.Views ?? v?.views ?? v?.view_count ?? v?.viewCount ?? v?.View_Count ?? 0
        )

        // Check for Subscribers (needed for viral score calculation)
        const subscribers = parseNumber(
          v?.Subscribers ?? v?.subscribers ?? v?.subscriber_count ?? v?.subscriberCount ?? 0
        )

        // Check for Viral_Score with many variations
        let viralScore = parseNumber(
          v?.Viral_Score ?? v?.viral_score ?? v?.viralScore ?? v?.ViralScore ?? 0
        )
        
        // Fallback: Calculate viral score if not provided (views / subscribers)
        if (viralScore === 0 && views > 0 && subscribers > 0) {
          viralScore = Math.round((views / subscribers) * 100) / 100 // Round to 2 decimals
          console.log(`📊 [Pain Point Miner] Calculated viral score: ${views} / ${subscribers} = ${viralScore}`)
        } else if (viralScore === 0 && views > 0) {
          console.log(`⚠️ [Pain Point Miner] Cannot calculate viral score: views=${views}, subscribers=${subscribers}`)
        }

        // Check for Days_Ago with many variations
        let daysAgo = parseNumber(
          v?.Days_Ago ?? v?.days_ago ?? v?.daysAgo ?? v?.DaysAgo ?? v?.days_ago_published ?? 0
        )
        
        // Fallback: Calculate days ago from published date if not provided
        if (daysAgo === 0) {
          const publishedDateStr = v?.Published_Date ?? v?.published_date ?? v?.publishedAt ?? v?.published_at ?? v?.published ?? ''
          if (publishedDateStr) {
            try {
              const publishedDate = new Date(publishedDateStr)
              if (!isNaN(publishedDate.getTime())) {
                const now = new Date()
                const diffTime = Math.abs(now.getTime() - publishedDate.getTime())
                daysAgo = Math.floor(diffTime / (1000 * 60 * 60 * 24))
                console.log(`📅 [Pain Point Miner] Calculated days ago: ${publishedDateStr} → ${daysAgo} days`)
              } else {
                console.log(`⚠️ [Pain Point Miner] Invalid date format: ${publishedDateStr}`)
              }
            } catch (e) {
              console.log(`⚠️ [Pain Point Miner] Date parsing error for "${publishedDateStr}":`, e)
            }
          } else {
            console.log(`⚠️ [Pain Point Miner] No published date found in video data. Available keys:`, Object.keys(v || {}))
          }
        }

        // Check for Likes
        const likes = parseNumber(
          v?.Likes ?? v?.likes ?? v?.like_count ?? v?.likeCount ?? 0
        )

        // Check for Comments
        const comments = parseNumber(
          v?.Comments ?? v?.comments ?? v?.comment_count ?? v?.commentCount ?? 0
        )

        return {
          Video_Title: String(v?.Video_Title ?? v?.Title ?? v?.video_title ?? v?.title ?? 'N/A'),
          Channel_Name: String(v?.Channel_Name ?? v?.Channel ?? v?.channel_name ?? v?.channelTitle ?? v?.channel ?? 'N/A'),
          Views: views,
          Subscribers: subscribers,
          Viral_Score: viralScore,
          Published_Date: String(v?.Published_Date ?? v?.published_date ?? v?.publishedAt ?? v?.published_at ?? ''),
          Days_Ago: daysAgo,
          Likes: likes,
          Comments: comments,
          Video_URL: url,
        }
      }

      const normalizeComment = (c: any, fallbackTitle?: string, fallbackUrl?: string) => {
        const videoId = String(c?.Video_ID ?? c?.video_id ?? '').trim()
        const url =
          String(c?.Video_URL ?? c?.video_url ?? '').trim() ||
          (fallbackUrl ? fallbackUrl : videoId ? `https://youtube.com/watch?v=${videoId}` : '')

        return {
          Comment_Text: String(c?.Comment_Text ?? c?.comment_text ?? c?.text ?? c?.Comment ?? ''),
          Likes: Number(c?.Likes ?? c?.likes ?? 0) || 0,
          Video_Title: String(c?.Video_Title ?? c?.video_title ?? c?.Video ?? c?.video ?? fallbackTitle ?? 'Unknown'),
          Video_URL: url,
        }
      }
      
      if (selectedMode === 'topic') {
        // Topic mode: extract videos and comments
        // Prefer videos_csv_data (properly formatted) over videos (may be incomplete)
        const rawVideos = response.videos_csv_data || response.videos || []
        console.log('🔍 [Pain Point Miner] Raw video data sample:', rawVideos[0])
        console.log('🔍 [Pain Point Miner] Using source:', response.videos_csv_data ? 'videos_csv_data' : 'videos')
        const normalizedVideos = rawVideos.map(normalizeVideo)
        console.log('✅ [Pain Point Miner] Normalized video sample:', normalizedVideos[0])
        setExtractedVideos(normalizedVideos)

        // Prefer explicit comment arrays; fall back to `csv_data` (some backends use it for comment rows)
        const rawComments: any[] =
          (response.comments && response.comments.length > 0)
            ? response.comments
            : (response.csv_data && response.csv_data.length > 0)
              ? response.csv_data
              : []

        const commentsWithUrls = rawComments.map(c => normalizeComment(c))
        setExtractedComments(commentsWithUrls)
        setExtractionStats({
          videos_found: response.stats.videos_found || normalizedVideos.length || 0,
          comments_collected: response.stats.comments_collected,
          topic: topic.trim(),
          timeframe: timeframeNum || 0,
          region: region,
        })
        
        // Generate preview
        const preview = generatePainPointPreview(commentsWithUrls.map(c => ({ text: c.Comment_Text })))
        setPreviewJson(preview)
        setReportStatus('extracted')
      } else {
        // Video mode: single video with comments
        setExtractedVideos([normalizeVideo({
          Video_Title: response.video_title || 'Unknown Video',
          Video_ID: videoUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1] || '',
          Channel_Name: response.video_channel || 'Single Video',
          Views: 0,
          Likes: 0,
          Comments: response.stats.comments_collected,
          Published_Date: '',
          Viral_Score: 0,
          Days_Ago: 0,
          Video_URL: videoUrl.trim(),
        })])
        
        // Store comments from extraction
        const rawComments: any[] =
          (response.comments && response.comments.length > 0)
            ? response.comments
            : (response.csv_data && response.csv_data.length > 0)
              ? response.csv_data
              : []

        const commentsWithUrls = rawComments.map(c =>
          normalizeComment(c, response.video_title || 'Unknown Video', videoUrl.trim())
        )
        setExtractedComments(commentsWithUrls)
        setExtractionStats({
          videos_found: 1, // Single video
          comments_collected: response.stats.comments_collected,
          topic: response.video_title || videoUrl.trim(),
          timeframe: 0,
          region: region,
        })
        
        // Generate preview
        const preview = generatePainPointPreview(commentsWithUrls.map(c => ({ text: c.Comment_Text })))
        setPreviewJson(preview)
        setReportStatus('extracted')
      }
    } catch (err) {
      // Handle ApiResponseError for tier enforcement errors
      if (err instanceof ApiResponseError) {
        // Use standardized error messages from backend
        setError(err.message || 'Extraction failed. Please try again.')
        return
      }
      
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
    if (!token) {
      return
    }
    
    // For topic mode, require extracted videos. For video mode, we can proceed without extraction
    if (selectedMode === 'topic' && !extractedVideos.length) {
      return
    }

    if (!hasEnoughCredits(credits, 'DEEP')) {
      setError(`Insufficient credits. Need ${CREDIT_TIERS.DEEP.credits} credits (you have ${credits}).`)
      return
    }

    // Validation based on mode
    if (selectedMode === 'topic' && !topic.trim()) {
      setError('Please enter a topic/product name')
      return
    }
    
    if (selectedMode === 'video') {
      if (!videoUrl.trim()) {
        setError('Please enter a YouTube video URL')
        return
      }
      // Validate video URL format
      const videoUrlPattern = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/
      if (!videoUrlPattern.test(videoUrl.trim())) {
        setError('Please enter a valid YouTube video URL (e.g., https://www.youtube.com/watch?v=... or https://youtu.be/...)')
        return
      }
    }

    const commentVolumeNum = parseInt(commentVolume, 10)
    if (isNaN(commentVolumeNum) || commentVolumeNum < 100 || commentVolumeNum > 2000) {
      setError('Comment volume must be between 100 and 2000')
      return
    }

    setError(null)
    setIsGenerating(true)

    try {
      // Use saved key if available, otherwise use user-entered key
      const apiKeyToUse = hasSavedKey ? fullApiKeyForUse : youtubeApiKey.trim()

      // Build payload based on mode
      const reportPayload: any = {
        token,
        api_key: apiKeyToUse,
        mode: selectedMode,
        comment_volume: commentVolumeNum,
        region: region,
        report_type: 'DEEP', // 20 credits
      }
      
      // Add mode-specific fields
      if (selectedMode === 'topic') {
        if (!topic.trim()) {
          setError('Please enter a topic/product name')
          setIsGenerating(false)
          return
        }
        reportPayload.product = topic.trim()
      } else if (selectedMode === 'video') {
        if (!videoUrl.trim()) {
          setError('Please enter a YouTube video URL')
          setIsGenerating(false)
          return
        }
        reportPayload.video_url = videoUrl.trim()
      }
      
      console.log('🚀 [Pain Point Miner] Generating report with payload:', {
        mode: reportPayload.mode,
        product: reportPayload.product,
        video_url: reportPayload.video_url,
        comment_volume: reportPayload.comment_volume,
      })
      
      const response = await generateYouTubePainPointReport(reportPayload)
      
      console.log('✅ [Pain Point Miner] Report generated:', {
        report_length: response.report?.length || 0,
        stats: response.stats,
        csv_data_length: response.csv_data?.length || 0,
        credits_remaining: response.credits_remaining,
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
        `BlitzResearch YouTube Pain Point Report`,
        {
          badgeTitle: '💬 YOUTUBE PAIN POINT REPORT',
          rows: [
            { label: 'Mode', value: selectedMode === 'topic' ? 'Topic' : 'Single video' },
            { label: 'Topic', value: selectedMode === 'topic' ? (topic.trim() || '—') : '—' },
            { label: 'Video URL', value: selectedMode === 'video' ? (videoUrl.trim() || '—') : '—' },
            { label: 'Comments Analyzed', value: String((response.stats?.comments_analyzed ?? extractedComments.length).toLocaleString()) },
            { label: 'Pain Points Found', value: String(response.stats?.pain_points_found ?? 0) },
            { label: 'Avg Likes', value: String(response.stats?.avg_likes?.toFixed(1) ?? '0.0') },
          ],
          footerText: 'Professional pain point analysis report generated using BlitzResearch',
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

  const handleDownloadVideoListCSV = () => {
    if (!extractedVideos.length) return

    // Download video-level CSV from free extraction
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
    a.download = `pain_point_miner_videos_${topic.replace(/[^a-z0-9]/gi, '_')}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleDownloadCommentsCSV = () => {
    // Use comments from report if available, otherwise use comments from free extraction
    let commentsData: Array<{
      Comment_Text: string
      Likes: number
      Video_Title: string
      Video_URL: string
    }> = []

    if (reportResponse && reportResponse.csv_data && reportResponse.csv_data.length > 0) {
      // Use comment-level CSV from Pain Point Miner report (classified comments)
      commentsData = reportResponse.csv_data
    } else if (extractedComments.length > 0) {
      // Use comments from free extraction
      commentsData = extractedComments
    } else {
      setError('No comments CSV available. Please extract data first.')
      return
    }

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
    a.download = `pain_point_miner_comments_${topic.replace(/[^a-z0-9]/gi, '_')}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleDownloadReport = () => {
    if (!reportResponse) {
      setError('No report available to download. Please generate a report first.')
      return
    }

    // Get the topic/product name for the filename and title
    const reportTitle = selectedMode === 'topic' 
      ? topic.trim() || 'Unknown Product'
      : extractionStats?.topic || videoUrl.trim() || 'Unknown Video'
    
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
    <title>BlitzResearch Pain Point Miner Report - ${reportTitle}</title>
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
        blockquote { background: #f8f9fa; border-left: 4px solid #95a5a6; padding: 10px 15px; margin: 5px 0 15px 0; font-style: italic; }
    </style>
</head>
<body>
    <div class="container">
        <div style="background: #f8f9fa; border: 2px solid #3498db; border-radius: 8px; padding: 20px; margin-bottom: 30px; text-align: center;">
            <h3 style="margin: 0 0 15px 0; color: #2c3e50; border: none;">🧠 PAIN POINT MINER REPORT</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; text-align: left;">
                <div><strong>${selectedMode === 'topic' ? 'Product' : 'Video'}:</strong> ${reportTitle}</div>
                <div><strong>Comments Analyzed:</strong> ${reportResponse.stats.comments_analyzed || 0}</div>
                <div><strong>Pain Points Found:</strong> ${reportResponse.stats.pain_points_found || 0}</div>
                <div><strong>Avg Likes:</strong> ${reportResponse.stats.avg_likes || 0}</div>
                <div><strong>Generated:</strong> ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                <div style="grid-column: 1 / -1; text-align: center; margin-top: 10px; padding-top: 15px; border-top: 1px solid #dee2e6;"><strong>Powered by BlitzResearch Systems</strong></div>
            </div>
        </div>
        ${markdownHtml}
        <div class="footer">
            <p><strong>Professional pain point analysis report generated using BlitzResearch</strong> | Analyzing user complaints</p>
        </div>
    </div>
</body>
</html>`
    }

    try {
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `pain_point_miner_${reportTitle.replace(/[^a-z0-9]/gi, '_')}_report.html`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Error downloading report:', err)
      setError('Failed to download report. Please try again.')
    }
  }

  // Get preview data (first 10 rows)
  const previewData = (extractedVideos || []).slice(0, 10)

  // Get unique channels count
  const uniqueChannels = new Set((extractedVideos || []).map(v => v.Channel_Name)).size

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
              const currentMode = selectedMode === 'topic' ? 'topic' : 'video'
              const prefillData: any = { mode: currentMode }
              if (currentMode === 'topic' && topic) {
                prefillData.topic = topic
              } else if (currentMode === 'video' && videoUrl) {
                prefillData.video_url = videoUrl
              }
              window.dispatchEvent(new CustomEvent('blitz:navigate', {
                detail: { mainNav: 'YouTube', nestedNav: 'Audience Signal Miner', prefillData }
              }))
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm"
          >
            Go to Audience Signal Miner
          </Button>
          <Button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('blitz:navigate', {
                detail: { mainNav: 'YouTube', nestedNav: 'Format Miner' }
              }))
            }}
            variant="outline"
            className="text-sm"
          >
            Go to Format Miner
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
            <MessageSquare className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Pain Point Miner</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Extract and analyze user complaints to identify product pain points.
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
            {['Product Managers', 'UX Research', 'Feature Planning', 'User Feedback', 'Pain Points'].map((chip) => (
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

      {/* Step 2: Mode Selection */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            2
          </div>
          <h2 className="text-2xl font-semibold text-black">Mode Selection</h2>
        </div>

        <div className="ml-12">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Topic / Product Mode */}
            <button
              type="button"
              onClick={() => handleModeChange('topic')}
              className={cn(
                "relative p-5 rounded-lg text-left transition-all",
                // Selected state
                selectedMode === 'topic'
                  ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                  : // Available but not selected
                  "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
              )}
            >
              {/* Left accent bar for selected state */}
              {selectedMode === 'topic' && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
              )}

              {/* Credits badge */}
              <div className="absolute top-3 right-3">
                <span className={cn(
                  "text-xs font-medium",
                  selectedMode === 'topic' ? "text-black" : "text-gray-600"
                )}>
                  {CREDIT_TIERS.DEEP.credits}cr
                </span>
              </div>
              
              <div className="mt-6 space-y-2">
                <h3 className={cn(
                  "font-semibold text-lg",
                  selectedMode === 'topic'
                    ? "text-black font-bold"
                    : "text-black"
                )}>
                  Topic / Product Mode
                </h3>
                <p className={cn(
                  "text-sm leading-relaxed",
                  selectedMode === 'topic'
                    ? "text-gray-900"
                    : "text-gray-700"
                )}>
                  Market-wide analysis across multiple videos
                </p>
              </div>
            </button>

            {/* Specific Video Mode */}
            <button
              type="button"
              onClick={() => handleModeChange('video')}
              className={cn(
                "relative p-5 rounded-lg text-left transition-all",
                // Selected state
                selectedMode === 'video'
                  ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                  : // Available but not selected
                  "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
              )}
            >
              {/* Left accent bar for selected state */}
              {selectedMode === 'video' && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
              )}

              {/* Credits badge */}
              <div className="absolute top-3 right-3">
                <span className={cn(
                  "text-xs font-medium",
                  selectedMode === 'video' ? "text-black" : "text-gray-600"
                )}>
                  {CREDIT_TIERS.DEEP.credits}cr
                </span>
              </div>
              
              <div className="mt-6 space-y-2">
                <h3 className={cn(
                  "font-semibold text-lg",
                  selectedMode === 'video'
                    ? "text-black font-bold"
                    : "text-black"
                )}>
                  Specific Video Mode
                </h3>
                <p className={cn(
                  "text-sm leading-relaxed",
                  selectedMode === 'video'
                    ? "text-gray-900"
                    : "text-gray-700"
                )}>
                  Analyze comments from a single video link
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Step 3: YouTube API Key - Only show if no saved key */}
      {!hasSavedKey && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              3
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
                    disabled={isExtracting}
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

      {/* Step 4: Input Form (or Step 3 if API key is saved) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 3 : 4}
            </div>
            <h2 className="text-2xl font-semibold text-black">Input Form</h2>
          </div>
          <span className="text-xs text-gray-500">
            Mode: {selectedMode === 'topic' ? 'Topic / Product' : 'Specific Video'}
          </span>
        </div>

        <div className="ml-12 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Dynamic inputs based on mode */}
            {selectedMode === 'topic' ? (
              <>
                {/* Topic/Product */}
                <div className="space-y-2 md:col-span-2">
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
              </>
            ) : (
              <>
                {/* Video URL */}
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium text-black">YouTube Video URL *</label>
                  <Input
                    type="text"
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                    className="bg-white text-black border-gray-300"
                  />
                </div>
              </>
            )}

            {/* Comment Volume (common to both modes) */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black">
                {selectedMode === 'topic' ? 'Comment Volume' : 'Max Comments'}
              </label>
              <select
                value={commentVolume}
                onChange={(e) => setCommentVolume(e.target.value)}
                disabled={isExtracting || (!hasSavedKey && !youtubeApiKey.trim())}
                className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="100">100 comments</option>
                <option value="250">250 comments</option>
                <option value="500">500 comments</option>
                <option value="750">750 comments</option>
                <option value="1000">1,000 comments</option>
                <option value="1500">1,500 comments</option>
                <option value="2000">2,000 comments</option>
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
                disabled={
                  isExtracting || 
                  (!hasSavedKey && !youtubeApiKey.trim()) || 
                  (selectedMode === 'topic' && !topic.trim()) ||
                  (selectedMode === 'video' && !videoUrl.trim()) ||
                  isFreeExtractionLimitReached(userPlan)
                }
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
                    Extract Comments (FREE)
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

      {/* Step 5: Data Preview (or Step 4 if API key is saved, only after extraction) */}
      {extractionStats && (selectedMode === 'topic' ? extractedVideos.length > 0 : true) && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 4 : 5}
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
                {selectedMode === 'topic' 
                  ? `Collected ${extractionStats.comments_collected} complaint-relevant comments from ${extractionStats.videos_found} videos`
                  : `Ready to analyze comments from video`}
              </span>
            </div>

            {/* Preview Table - Only show for topic mode */}
            {selectedMode === 'topic' && extractedVideos.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
                <div className="p-4 border-b border-gray-300 bg-gray-50">
                  <h3 className="font-semibold text-black">Video Preview (first 10 rows)</h3>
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
                          <td className="px-4 py-3 text-sm text-gray-700 max-w-xs truncate">{row.Video_Title || 'N/A'}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{row.Channel_Name || 'N/A'}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{(row.Views || 0).toLocaleString()}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{(row.Viral_Score ?? 0)}x</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{(row.Days_Ago ?? 'N/A')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Comments Preview Table */}
            {extractedComments.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
                <div className="p-4 border-b border-gray-300 bg-gray-50">
                  <h3 className="font-semibold text-black">Comments Preview (first 10 rows)</h3>
                </div>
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
                      {(extractedComments || []).slice(0, 10).map((comment, idx) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="px-4 py-3 text-sm text-gray-700 max-w-md">{comment.Comment_Text}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{comment.Likes}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{comment.Video_Title}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Preview */}
      {extractionStats && previewJson && (
        <ReportPreview
          extractedCount={extractionStats.comments_collected}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadVideoListCSV}
          downloadCsvLabel="Download videos CSV"
          extraCsvActions={
            <Button
              onClick={handleDownloadCommentsCSV}
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              disabled={extractedComments.length === 0 && (!reportResponse || !reportResponse.csv_data || reportResponse.csv_data.length === 0)}
            >
              <Download className="w-4 h-4 mr-2" />
              Download comments CSV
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
              link.setAttribute('download', `pain_point_report_${selectedMode === 'topic' ? topic.replace(/[^a-z0-9]/gi, '_') : 'video'}.html`)
              link.style.visibility = 'hidden'
              document.body.appendChild(link)
              link.click()
              document.body.removeChild(link)
            }
          }}
          credits={credits}
          estimatedCredits={(() => {
            const commentVolumeNum = parseInt(commentVolume, 10) || 0
            const creditEstimate = commentVolumeNum > 0 ? estimateCredits(commentVolumeNum, 'comments', 'DEEP') : null
            return creditEstimate ? getExactCreditEstimate('DEEP', creditEstimate.bucket) : CREDIT_TIERS.DEEP.credits
          })()}
          isGenerating={isGenerating}
          canGenerate={extractedComments.length > 0 && !isZeroCredits(credits) && hasEnoughCredits(credits, 'DEEP') && !isFreeReportLimitReached(userPlan)}
          toolConfig={painPointMinerConfig}
        />
      )}

      {/* Step 6: Output Options (or Step 5 if API key is saved, only after extraction) - OLD, REPLACED BY ReportPreview */}
      {false && extractionStats && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                {hasSavedKey ? 5 : 6}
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
                    disabled={extractedComments.length === 0 && (!reportResponse || !reportResponse.csv_data || reportResponse.csv_data.length === 0)}
                    className="w-full bg-blue-500 hover:bg-blue-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Comments CSV
                  </Button>
                  <div className="text-xs text-gray-600 text-center">
                    {reportResponse && reportResponse.csv_data && reportResponse.csv_data.length > 0 
                      ? `${reportResponse.csv_data.length} classified comments` 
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
                  Generate pain point analysis with AI insights.
                </p>
                {(() => {
                  const commentVolumeNum = parseInt(commentVolume, 10) || 0
                  const creditEstimate = commentVolumeNum > 0 ? estimateCredits(commentVolumeNum, 'comments', 'DEEP') : null
                  const estimatedCredits = creditEstimate ? getExactCreditEstimate('DEEP', creditEstimate.bucket) : CREDIT_TIERS.DEEP.credits
                  const isLargeDataset = creditEstimate?.bucket === 'LARGE'
                  const isDatasetExceeded = creditEstimate?.bucket === 'EXCEEDED'
                  const canGenerate = extractedVideos.length > 0 && 
                    !isZeroCredits(credits) && 
                    hasEnoughCredits(credits, 'DEEP', isLargeDataset)
                  
                  return (
                    <>
                      <Button
                        onClick={confirmGenerateReport}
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
                            Generate Pain Point Report
                          </>
                        )}
                      </Button>
                      {/* Exact credits display */}
                      {commentVolumeNum > 0 && (
                        <div className="mt-2 text-xs text-gray-600">
                          {isDatasetExceeded ? (
                            <>This report will use {CREDIT_TIERS.DEEP.credits + 10} credits (random 2,000 comment sample)</>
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
                      {isLargeDataset && commentVolumeNum > 0 && (
                        <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                          <div className="font-medium mb-1">⚠️ Large dataset detected ({commentVolumeNum.toLocaleString()} comments)</div>
                          <div>This will cost 10 extra credits. Total: {estimatedCredits} credits</div>
                        </div>
                      )}
                      {/* Dataset exceeded warning */}
                      {isDatasetExceeded && commentVolumeNum > 0 && (
                        <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                          <div className="font-medium mb-1">⚠️ Dataset too large ({commentVolumeNum.toLocaleString()} comments)</div>
                          <div>Report will use a random sample of 2,000 comments. Use CSV download to analyze all {commentVolumeNum.toLocaleString()} comments.</div>
                        </div>
                      )}
                      {getLowCreditWarning(credits, 'DEEP') && (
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

      {/* Step 7: Report Download (or Step 6 if API key is saved, after generation) */}
      {reportHtml && !isGenerating && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              {hasSavedKey ? 6 : 7}
            </div>
            <h2 className="text-2xl font-semibold text-black">Report Ready</h2>
          </div>

          <div className="ml-12">
            <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2 mb-4">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <span className="text-green-800 font-medium">
                Report generated successfully! Found {reportResponse?.stats?.pain_points_found ?? 0} pain points from {reportResponse?.stats?.comments_analyzed ?? 0} comments.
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

