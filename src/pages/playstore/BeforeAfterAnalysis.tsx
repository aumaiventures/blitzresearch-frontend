import { useState, useEffect } from 'react'
import { Bug, Zap, Download, Rocket, CheckCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlReport } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, ReportType, formatCreditsUsed, estimateCredits, getExactCreditEstimate, DataSizeBucket } from '@/lib/credits'
import { extractReviews, generateReport, type Review, type RatingDistribution } from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { beforeAfterConfig } from '@/lib/reportPreviewConfigs'
import { generateBeforeAfterPreview, type PreviewJson } from '@/lib/previewUtils'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface BeforeAfterAnalysisProps {
  navigationContext?: NavigationContext | null
}

export function BeforeAfterAnalysis({ navigationContext }: BeforeAfterAnalysisProps = {}) {
  const { token, credits, setCredits } = useAuth()
  // Mode is fixed to before_after
  const selectedMode = 'before_after'
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewTab, setPreviewTab] = useState<'before' | 'after'>('before')
  
  // Form data
  const [playStoreUrl, setPlayStoreUrl] = useState('')
  // Before–After Analysis specific inputs
  const [eventDate, setEventDate] = useState('')
  const [maxReviewsPerPeriod, setMaxReviewsPerPeriod] = useState('1000')
  const [windowSize, setWindowSize] = useState('30') // days before and after
  
  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      
      // Pre-fill app URL
      if (prefillData?.playStoreUrl) {
        setPlayStoreUrl(prefillData.playStoreUrl)
      }
    }
  }, [navigationContext])
  
  // Extracted data
  const [extractedData, setExtractedData] = useState<{
    reviews: Review[]
    app_title: string
    global_stats: RatingDistribution
    sample_stats: RatingDistribution
    total_scraped: number
    clean_reviews: number
    duplicates: number
    quality_score: number
    // Before–After specific data
    before_reviews?: Review[]
    after_reviews?: Review[]
    before_stats?: RatingDistribution
    after_stats?: RatingDistribution
    before_count?: number
    after_count?: number
    avg_rating_before?: number
    avg_rating_after?: number
  } | null>(null)
  
  // Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [creditBreakdown, setCreditBreakdown] = useState<{
    base_credits?: number
    data_size_bucket?: DataSizeBucket
    credits_used?: number
    report_type?: ReportType
  } | null>(null)
  
  // Report preview state
  const [reportStatus, setReportStatus] = useState<'extracted' | 'preview' | 'full'>('extracted')
  const [previewJson, setPreviewJson] = useState<PreviewJson | null>(null)

  // Get report type - fixed to DEEP for Before–After Analysis
  const getReportType = (): ReportType => 'DEEP' // 20 credits

  // Estimate credits based on review count
  // For Before-After, use the actual before + after count, not clean_reviews
  const getCreditEstimate = () => {
    if (!extractedData) return null
    const totalReviews = (extractedData.before_count || 0) + (extractedData.after_count || 0)
    // Fallback to clean_reviews if counts not available
    const reviewCount = totalReviews > 0 ? totalReviews : extractedData.clean_reviews
    return estimateCredits(reviewCount, 'reviews', getReportType())
  }

  const creditEstimate = getCreditEstimate()
  const estimatedCredits = creditEstimate ? getExactCreditEstimate(getReportType(), creditEstimate.bucket) : null
  const isDatasetExceeded = creditEstimate?.bucket === 'EXCEEDED'
  const isLargeDataset = creditEstimate?.bucket === 'LARGE'

  const getCreditsNeeded = (): number => {
    if (estimatedCredits !== null) return estimatedCredits
    return CREDIT_TIERS[getReportType()].credits
  }

  // Allow generation even if exceeded - backend will use random subset
  // Use estimatedCredits if available, otherwise fall back to base tier cost
  const creditsNeeded = estimatedCredits !== null ? estimatedCredits : CREDIT_TIERS[getReportType()].credits
  const canGenerateReport = extractedData && 
    credits >= creditsNeeded && 
    !isZeroCredits(credits)

  // Bucket reviews by rating
  const bucketReviews = (reviews: Review[]) => {
    const oneStar = reviews.filter(r => r.Rating <= 2)
    const mixed = reviews.filter(r => r.Rating === 3)
    const fiveStar = reviews.filter(r => r.Rating >= 4)
    return { oneStar, mixed, fiveStar }
  }

  // Calculate sample rating distribution from clean reviews
  const calculateSampleDistribution = (reviews: Review[]): RatingDistribution => {
    const distribution: RatingDistribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }
    reviews.forEach(review => {
      const rating = review.Rating.toString() as keyof RatingDistribution
      if (distribution[rating] !== undefined) {
        distribution[rating]++
      }
    })
    return distribution
  }

  const handleExtract = async () => {
    if (!token) {
      setError('Please log in first')
      return
    }

    if (!playStoreUrl.trim()) {
      setError('Please enter a Play Store URL')
      return
    }

    if (!eventDate) {
      setError('Please select an event/update date')
      return
    }
    const maxRevsPerPeriod = parseInt(maxReviewsPerPeriod, 10)
    if (isNaN(maxRevsPerPeriod) || maxRevsPerPeriod < 100 || maxRevsPerPeriod > 5000) {
      setError('Max reviews per period must be between 100 and 5,000')
      return
    }
    const window = parseInt(windowSize, 10)
    if (isNaN(window) || window < 7 || window > 90) {
      setError('Window size must be between 7 and 90 days')
      return
    }

    setError(null)
    setIsExtracting(true)

    try {
      // Before–After extraction
      const maxRevsPerPeriod = parseInt(maxReviewsPerPeriod, 10)
      const window = parseInt(windowSize, 10)
      console.log('🔍 [Before-After] Extraction request:', {
        app_url: playStoreUrl,
        max_reviews: maxRevsPerPeriod * 2, // Total cap
        analysis_mode: selectedMode,
        event_date: eventDate,
        window_size: window,
        max_reviews_per_period: maxRevsPerPeriod // Per-period limit (backend respects this)
      })
      
      const response = await extractReviews(
        token, 
        playStoreUrl, 
        maxRevsPerPeriod * 2, // Total max reviews (cap for both periods)
        selectedMode,
        eventDate,
        window,
        maxRevsPerPeriod // max_reviews_per_period: backend will use this to limit each period
      )
      
      console.log('📥 [Before-After] Extraction response:', {
        has_before_reviews: !!response.before_reviews,
        before_reviews_count: response.before_reviews?.length || 0,
        has_after_reviews: !!response.after_reviews,
        after_reviews_count: response.after_reviews?.length || 0,
        total_reviews: response.reviews?.length || 0,
        clean_reviews: response.clean_reviews,
        response_keys: Object.keys(response),
        before_count: response.before_count,
        after_count: response.after_count
      })
      
      // If backend doesn't split reviews, split them on frontend based on event date
      let beforeReviews: Review[] = []
      let afterReviews: Review[] = []
      
      if (response.before_reviews && response.after_reviews) {
        // Backend already split them
        beforeReviews = response.before_reviews
        afterReviews = response.after_reviews
      } else if (response.reviews && eventDate) {
        // Backend returned all reviews, split by event date
        const eventDateObj = new Date(eventDate)
        // Set time to start of day for accurate comparison
        eventDateObj.setHours(0, 0, 0, 0)
        
        beforeReviews = response.reviews.filter(review => {
          try {
            const reviewDate = new Date(review.Review_Date)
            reviewDate.setHours(0, 0, 0, 0)
            return reviewDate < eventDateObj
          } catch (e) {
            // If date parsing fails, skip this review
            return false
          }
        })
        afterReviews = response.reviews.filter(review => {
          try {
            const reviewDate = new Date(review.Review_Date)
            reviewDate.setHours(0, 0, 0, 0)
            return reviewDate >= eventDateObj
          } catch (e) {
            // If date parsing fails, skip this review
            return false
          }
        })
      } else if (response.reviews) {
        // Fallback: if no event date, use all reviews as "after"
        afterReviews = response.reviews
        beforeReviews = []
      }
      
      // Debug logging
      console.log('Before-After Extraction:', {
        totalReviews: response.reviews?.length || 0,
        beforeCount: beforeReviews.length,
        afterCount: afterReviews.length,
        eventDate,
        hasBackendSplit: !!(response.before_reviews && response.after_reviews)
      })
      
      // Calculate distributions for before and after
      const beforeDistribution = calculateSampleDistribution(beforeReviews)
      const afterDistribution = calculateSampleDistribution(afterReviews)
      
      // Calculate average ratings
      const avgRatingBefore = beforeReviews.length 
        ? beforeReviews.reduce((sum, r) => sum + r.Rating, 0) / beforeReviews.length 
        : 0
      const avgRatingAfter = afterReviews.length
        ? afterReviews.reduce((sum, r) => sum + r.Rating, 0) / afterReviews.length
        : 0
      
      setExtractedData({
        reviews: [...beforeReviews, ...afterReviews],
        app_title: response.app_title,
        global_stats: response.global_stats,
        sample_stats: response.sample_stats || beforeDistribution, // Use before as default
        total_scraped: response.total_scraped,
        clean_reviews: response.clean_reviews,
        duplicates: response.duplicates,
        quality_score: response.quality_score,
        // Before–After specific
        before_reviews: beforeReviews,
        after_reviews: afterReviews,
        before_stats: beforeDistribution,
        after_stats: afterDistribution,
        before_count: beforeReviews.length,
        after_count: afterReviews.length,
        avg_rating_before: avgRatingBefore,
        avg_rating_after: avgRatingAfter,
      })
      
      // Generate preview data
      const beforeForPreview = beforeReviews.map(r => ({
        rating: r.Rating,
        review_text: r.Review_Text,
      }))
      const afterForPreview = afterReviews.map(r => ({
        rating: r.Rating,
        review_text: r.Review_Text,
      }))
      const preview = generateBeforeAfterPreview(beforeForPreview, afterForPreview)
      setPreviewJson(preview)
      setReportStatus('preview')
    } catch (err) {
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Network error') || err.message.includes('fetch')) {
          setError('Network error. Please check your connection. If this persists, the backend endpoint may not be available.')
        } else if (err.message.includes('not found') || err.message.includes('404')) {
          setError('Extraction endpoint not found. Please verify the backend is running and the endpoint exists.')
        } else if (err.message.includes('Invalid request') || err.message.includes('Invalid URL')) {
          setError('Invalid Play Store URL. Please check and try again.')
        } else if (err.message.includes('No reviews')) {
          setError('No reviews found for this app. Try a different app or increase max reviews.')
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

  const handleGenerateReport = async () => {
    // ReportPreview handles confirmation modal internally
  }

  const confirmGenerateReport = async () => {
    if (!token || !extractedData) return

    setError(null)
    setIsGenerating(true)

    try {
      // Before–After Analysis: Bucket reviews separately for before and after
      const { oneStar: beforeOneStar, mixed: beforeMixed, fiveStar: beforeFiveStar } = 
        bucketReviews(extractedData.before_reviews || [])
      const { oneStar: afterOneStar, mixed: afterMixed, fiveStar: afterFiveStar } = 
        bucketReviews(extractedData.after_reviews || [])

      // Prepare payload with Before/After specific fields
      const payload: any = {
        token,
        app_name: extractedData.app_title,
        total_reviews: extractedData.clean_reviews,
        analysis_mode: 'before_after' as const,
        report_type: getReportType(), // DEEP (20 credits) for Before-After
        global_rating_distribution: extractedData.global_stats,
        sample_rating_distribution: extractedData.sample_stats,
        event_date: eventDate, // Pass event date to backend
        before_count: extractedData.before_count || 0,
        after_count: extractedData.after_count || 0,
        // Before reviews
        before_one_star_reviews: beforeOneStar.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        before_mixed_reviews: beforeMixed.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        before_five_star_reviews: beforeFiveStar.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        // After reviews
        after_one_star_reviews: afterOneStar.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        after_mixed_reviews: afterMixed.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        after_five_star_reviews: afterFiveStar.map(r => ({
          Review_Text: r.Review_Text,
          User_Name: r.User_Name,
          Thumbs_Up: r.Thumbs_Up,
          Review_Date: r.Review_Date,
          Rating: r.Rating,
        })),
        // Rating distributions
        before_sample_rating_distribution: extractedData.before_stats,
        after_sample_rating_distribution: extractedData.after_stats,
      }

      const response = await generateReport(payload)
      
      // Store credit breakdown
      setCreditBreakdown({
        base_credits: response.base_credits,
        data_size_bucket: response.data_size_bucket,
        credits_used: response.credits_used,
        report_type: response.report_type,
      })
      
      // Convert markdown to HTML and wrap in full HTML template
      const htmlReport = markdownToHtmlReport(
        response.report,
        extractedData.app_title,
        extractedData.clean_reviews,
        undefined,
        extractedData.total_scraped,
        extractedData.global_stats,
        extractedData.sample_stats
      )
      
      setReportHtml(htmlReport)
      setReportStatus('full')
      setCredits(response.credits_remaining)
      
      // Clear any previous errors on success
      setError(null)
    } catch (err: any) {
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Insufficient credits')) {
          setError(err.message)
        } else if (err.message.includes('volume too large') || err.message.includes('ai_input_units')) {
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

  const handleDownloadCSV = () => {
    if (!extractedData) return

    // For Before–After mode, include Period column and merge before/after reviews
    const headers = ['Period', 'Review_Text', 'User_Name', 'Thumbs_Up', 'Review_Date', 'Rating']
    const beforeRows = (extractedData.before_reviews || []).map(r => [
      'Before',
      r.Review_Text,
      r.User_Name,
      r.Thumbs_Up,
      r.Review_Date,
      r.Rating,
    ])
    const afterRows = (extractedData.after_reviews || []).map(r => [
      'After',
      r.Review_Text,
      r.User_Name,
      r.Thumbs_Up,
      r.Review_Date,
      r.Rating,
    ])
    const rows = [...beforeRows, ...afterRows]

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${extractedData.app_title.replace(/[^a-z0-9]/gi, '_')}_before_after.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleDownloadReport = () => {
    if (!reportHtml) return

    const blob = new Blob([reportHtml], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${extractedData?.app_title.replace(/[^a-z0-9]/gi, '_')}_before_after_report.html`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Get preview data (first 10 rows)
  const previewData = extractedData?.reviews.slice(0, 10) || []

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex items-start justify-between">
        <div className="flex-1">
          {/* Breadcrumb Pill */}
          <div className="mb-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30">
              Play Store Intelligence
            </span>
          </div>

          {/* Page Title */}
          <div className="flex items-center gap-3 mb-2">
            <Bug className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">Before–After Analysis</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Compare sentiment and themes before vs after an update or major event.
          </p>
        </div>

        {/* Credits Card */}
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg px-4 py-3 min-w-[180px]">
          <div className="text-blue-400 font-semibold text-lg">{credits} Credits</div>
          <div className="text-gray-400 text-xs mt-1">Updates after report generation</div>
        </div>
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
            Compares two time windows of Play Store reviews to quantify what changed after an update or event—new complaint spikes, sentiment shifts, and emerging themes. You can always download raw data for DIY analysis.
          </p>
        </div>
      </div>

      {/* Step 2: Input Form */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            2
          </div>
          <h2 className="text-2xl font-semibold text-black">Input Form</h2>
        </div>

        <div className="ml-12 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Play Store URL */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-black">Play Store URL *</label>
              <Input
                type="url"
                placeholder="https://play.google.com/store/apps/details?id=..."
                value={playStoreUrl}
                onChange={(e) => setPlayStoreUrl(e.target.value)}
                disabled={isExtracting}
                className="bg-white text-black border-gray-300"
              />
            </div>

            {/* Event / Update Date */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black">Event / Update Date *</label>
              <Input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                disabled={isExtracting}
                className="bg-white text-black border-gray-300"
              />
            </div>

            {/* Max Reviews Per Period */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black">Max Reviews Per Period</label>
              <Input
                type="number"
                min="100"
                max="5000"
                value={maxReviewsPerPeriod}
                onChange={(e) => setMaxReviewsPerPeriod(e.target.value)}
                disabled={isExtracting}
                className="bg-white text-black border-gray-300"
              />
              <p className="text-xs text-gray-600">100–5,000 reviews per period (Before/After)</p>
            </div>

            {/* Window Size */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black">Window Size (days)</label>
              <Input
                type="number"
                min="7"
                max="90"
                value={windowSize}
                onChange={(e) => setWindowSize(e.target.value)}
                disabled={isExtracting}
                className="bg-white text-black border-gray-300"
              />
              <p className="text-xs text-gray-600">Days before and after event (default: 30)</p>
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
            <Button
              onClick={handleExtract}
              disabled={isExtracting || !playStoreUrl.trim()}
              className="bg-red-500 hover:bg-red-600 text-white px-6 py-6 disabled:opacity-50"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Extracting...
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 mr-2" />
                  Extract Data (FREE)
                </>
              )}
            </Button>
            <div className="flex-1">
              <p className="text-sm text-gray-600">
                Tip: Extraction is always free. AI report cost only applies when you generate the report.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Step 3: Data Preview */}
      {extractedData && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              3
            </div>
            <h2 className="text-2xl font-semibold text-black">Data Preview</h2>
          </div>

          <div className="ml-12 space-y-6">
            {/* Success Message */}
            <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <span className="text-green-800 font-medium">
                Extracted {extractedData.before_count || 0} clean reviews for BEFORE and {extractedData.after_count || 0} clean reviews for AFTER for "{extractedData.app_title}"
              </span>
            </div>

            {/* Summary Statistics - Before/After Split */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Before Reviews</div>
                <div className="text-2xl font-bold text-black">{extractedData.before_count || 0}</div>
                <div className="text-xs text-gray-500">clean reviews</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">After Reviews</div>
                <div className="text-2xl font-bold text-black">{extractedData.after_count || 0}</div>
                <div className="text-xs text-gray-500">clean reviews</div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Δ Avg Rating</div>
                <div className="text-2xl font-bold text-black">
                  {extractedData.avg_rating_after && extractedData.avg_rating_before
                    ? (extractedData.avg_rating_after - extractedData.avg_rating_before).toFixed(2)
                    : '0.00'}
                </div>
                <div className="text-xs text-gray-500">
                  {extractedData.avg_rating_after && extractedData.avg_rating_before
                    ? (extractedData.avg_rating_after > extractedData.avg_rating_before ? '↑ improved' : '↓ declined')
                    : 'N/A'}
                </div>
              </div>
              <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                <div className="text-sm text-gray-600 mb-1">Quality Score</div>
                <div className="text-2xl font-bold text-black">{extractedData.quality_score}</div>
                <div className="text-xs text-gray-500">signal strength</div>
              </div>
            </div>

            {/* Preview Table with Tabs */}
            <div className="bg-white rounded-lg border border-gray-300 overflow-hidden">
              <div className="p-4 border-b border-gray-300 bg-gray-50">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-black">Preview (first 10 rows)</h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPreviewTab('before')}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                        previewTab === 'before'
                          ? "bg-blue-500 text-white"
                          : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      )}
                    >
                      Before ({extractedData.before_count || 0})
                    </button>
                    <button
                      onClick={() => setPreviewTab('after')}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                        previewTab === 'after'
                          ? "bg-blue-500 text-white"
                          : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                      )}
                    >
                      After ({extractedData.after_count || 0})
                    </button>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-300">
                    <tr>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Review_Date</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Rating</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Thumbs_Up</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-black">Review_Text</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(previewTab === 'before' 
                      ? (extractedData.before_reviews || []).slice(0, 10)
                      : (extractedData.after_reviews || []).slice(0, 10)
                    ).map((row, idx) => (
                      <tr key={idx} className="border-b border-gray-200">
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Review_Date}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Rating}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{row.Thumbs_Up}</td>
                        <td className="px-4 py-3 text-sm text-gray-700 max-w-md truncate">{row.Review_Text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Report Preview */}
      {extractedData && (
        <ReportPreview
          extractedCount={(extractedData.before_count || 0) + (extractedData.after_count || 0) || extractedData.clean_reviews}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadCSV}
          onGenerateReport={confirmGenerateReport}
          onDownloadPDF={reportStatus === 'full' ? handleDownloadReport : undefined}
          credits={credits}
          estimatedCredits={estimatedCredits}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport && !isZeroCredits(credits)}
          isLargeDataset={isLargeDataset}
          isDatasetExceeded={isDatasetExceeded}
          toolConfig={beforeAfterConfig}
          previewContext={{ appTitle: extractedData.app_title }}
        />
      )}
    </div>
  )
}

