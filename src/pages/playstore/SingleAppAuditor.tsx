import { useState, useEffect } from 'react'
import { Bug, Zap, Download, Rocket, CheckCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlReport } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, ReportType, formatCreditsUsed, estimateCredits, getExactCreditEstimate, DataSizeBucket } from '@/lib/credits'
import { extractReviews, generateReport, type Review, type RatingDistribution } from '@/lib/api'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface SingleAppAuditorProps {
  navigationContext?: NavigationContext | null
}

export function SingleAppAuditor({ navigationContext }: SingleAppAuditorProps = {}) {
  const { token, credits, setCredits } = useAuth()
  const [selectedMode, setSelectedMode] = useState<string>('Bug Hunter')
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewTab, setPreviewTab] = useState<'before' | 'after'>('before')
  
  // Form data
  const [playStoreUrl, setPlayStoreUrl] = useState('')
  const [maxReviews, setMaxReviews] = useState('2000') // Default to 2000 to match Streamlit
  
  // Before–After Analysis specific inputs
  const [eventDate, setEventDate] = useState('')
  const [maxReviewsPerPeriod, setMaxReviewsPerPeriod] = useState('1000')
  const [windowSize, setWindowSize] = useState('30') // days before and after

  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData || navigationContext?.mode) {
      const { prefillData, mode } = navigationContext
      
      // Pre-fill app URL
      if (prefillData?.playStoreUrl) {
        setPlayStoreUrl(prefillData.playStoreUrl)
      }
      
      // Auto-select mode if provided
      if (mode) {
        // Map mode names to component mode IDs
        if (mode === 'Bug Hunter') {
          setSelectedMode('Bug Hunter')
        } else if (mode === 'Health Check') {
          setSelectedMode('Health Check')
        } else if (mode === 'before_after') {
          setSelectedMode('before_after')
        }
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

  // Reset report when mode changes
  const handleModeChange = (modeId: string) => {
    setSelectedMode(modeId)
    setReportHtml(null) // Clear previous report when mode changes
    setError(null) // Clear any errors
    setExtractedData(null) // Clear extracted data when mode changes
    setPreviewTab('before') // Reset preview tab
  }

  const modes = [
    {
      id: 'Bug Hunter',
      title: 'Bug Hunter',
      description: 'Find ALL bugs/issues and cluster complaints for QA prioritization.',
      credits: '10cr',
      available: true,
    },
    {
      id: 'Health Check',
      title: 'Health Check',
      description: 'Overall app health, sentiment, and ranked feature requests.',
      credits: '15cr',
      available: true,
    },
    {
      id: 'before_after',
      title: 'Before–After Analysis',
      description: 'Before/After comparison of an update or major event to measure impact.',
      credits: '20cr',
      available: true,
    },
  ]

  const chips = ['PMs', 'QA', 'App Dev', 'Fast triage', 'Impact tracking']

  // Get report type and credits needed
  const getReportType = (): ReportType => {
    if (selectedMode === 'Bug Hunter') {
      return 'QUICK' // 10 credits
    }
    if (selectedMode === 'Health Check') {
      return 'STANDARD' // 15 credits
    }
    if (selectedMode === 'before_after') {
      return 'DEEP' // 20 credits
    }
    return 'STANDARD' // Default fallback
  }

  // Estimate credits based on review count
  const getCreditEstimate = () => {
    if (!extractedData) return null
    return estimateCredits(extractedData.clean_reviews, 'reviews', getReportType())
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
  const canGenerateReport = extractedData && 
    hasEnoughCredits(credits, getReportType(), isLargeDataset) && 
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

    // Validation based on mode
    if (selectedMode === 'before_after') {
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
    } else {
      const maxRevs = parseInt(maxReviews, 10)
      if (isNaN(maxRevs) || maxRevs < 100 || maxRevs > 10000) {
        setError('Max reviews must be between 100 and 10,000')
        return
      }
    }

    setError(null)
    setIsExtracting(true)

    try {
      if (selectedMode === 'before_after') {
        // Before–After extraction
        const maxRevsPerPeriod = parseInt(maxReviewsPerPeriod, 10)
        const window = parseInt(windowSize, 10)
        const response = await extractReviews(
          token, 
          playStoreUrl, 
          maxRevsPerPeriod * 2, // Total for both periods
          selectedMode,
          eventDate,
          window
        )
        
        console.log('🔍 [Before–After] Extraction response:', {
          has_before_reviews: !!response.before_reviews,
          before_reviews_count: response.before_reviews?.length || 0,
          has_after_reviews: !!response.after_reviews,
          after_reviews_count: response.after_reviews?.length || 0,
          total_reviews: response.reviews?.length || 0,
          clean_reviews: response.clean_reviews,
          response_keys: Object.keys(response),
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
          beforeReviews = response.reviews.filter(review => {
            const reviewDate = new Date(review.Review_Date)
            return reviewDate < eventDateObj
          })
          afterReviews = response.reviews.filter(review => {
            const reviewDate = new Date(review.Review_Date)
            return reviewDate >= eventDateObj
          })
          console.log('📊 [Before–After] Split reviews on frontend:', {
            before: beforeReviews.length,
            after: afterReviews.length,
            eventDate,
          })
        }
        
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
        
        console.log('✅ [Before–After] Setting extracted data:', {
          before_count: beforeReviews.length,
          after_count: afterReviews.length,
          total: beforeReviews.length + afterReviews.length,
        })
        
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
      } else {
        // Regular extraction (Bug Hunter / Health Check / DIY)
        const maxRevs = parseInt(maxReviews, 10)
        const response = await extractReviews(token, playStoreUrl, maxRevs)
        
        // Calculate sample distribution from clean reviews
        const sampleDistribution = calculateSampleDistribution(response.reviews)
        
        setExtractedData({
          reviews: response.reviews,
          app_title: response.app_title,
          global_stats: response.global_stats,
          sample_stats: sampleDistribution,
          total_scraped: response.total_scraped,
          clean_reviews: response.clean_reviews,
          duplicates: response.duplicates,
          quality_score: response.quality_score,
        })
      }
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
    if (!token || !extractedData) return

    if (!hasEnoughCredits(credits, getReportType())) {
      setError(`Insufficient credits. Need ${getCreditsNeeded()} credits (you have ${credits}).`)
      return
    }

    setError(null)
    setIsGenerating(true)

    try {
      if (selectedMode === 'before_after') {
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
        setCredits(response.credits_remaining)
      } else {
        // Regular mode (Bug Hunter / Health Check)
        // Bucket reviews
        const { oneStar, mixed, fiveStar } = bucketReviews(extractedData.reviews)

        // Prepare payload - only send required fields
        const payload = {
          token,
          app_name: extractedData.app_title,
          total_reviews: extractedData.clean_reviews,
          analysis_mode: selectedMode === 'Bug Hunter' ? 'bug_hunter' as const : 'health_check' as const,
          report_type: getReportType(), // QUICK for Bug Hunter, STANDARD for Health Check
          global_rating_distribution: extractedData.global_stats,
          sample_rating_distribution: extractedData.sample_stats,
          one_star_reviews: oneStar.map(r => ({
            Review_Text: r.Review_Text,
            User_Name: r.User_Name,
            Thumbs_Up: r.Thumbs_Up,
            Review_Date: r.Review_Date,
            Rating: r.Rating,
          })),
          mixed_reviews: mixed.map(r => ({
            Review_Text: r.Review_Text,
            User_Name: r.User_Name,
            Thumbs_Up: r.Thumbs_Up,
            Review_Date: r.Review_Date,
            Rating: r.Rating,
          })),
          five_star_reviews: fiveStar.map(r => ({
            Review_Text: r.Review_Text,
            User_Name: r.User_Name,
            Thumbs_Up: r.Thumbs_Up,
            Review_Date: r.Review_Date,
            Rating: r.Rating,
          })),
        }

        const response = await generateReport(payload)
        
        // Store credit breakdown
        setCreditBreakdown({
          base_credits: response.base_credits,
          data_size_bucket: response.data_size_bucket,
          credits_used: response.credits_used,
          report_type: response.report_type,
        })
        
        // Convert markdown to HTML and wrap in full HTML template (like Streamlit does)
        const htmlReport = markdownToHtmlReport(
          response.report, // Markdown from backend
          extractedData.app_title, // App title
          extractedData.clean_reviews, // Sample size
          undefined, // All-time rating (not available from extraction)
          extractedData.total_scraped, // Total reviews
          extractedData.global_stats, // Global rating distribution
          extractedData.sample_stats // Sample rating distribution
        )
        
        setReportHtml(htmlReport)
        setCredits(response.credits_remaining)
      }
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
    if (selectedMode === 'before_after' && extractedData.before_reviews && extractedData.after_reviews) {
      const headers = ['Period', 'Review_Text', 'User_Name', 'Thumbs_Up', 'Review_Date', 'Rating']
      const beforeRows = extractedData.before_reviews.map(r => [
        'Before',
        r.Review_Text,
        r.User_Name,
        r.Thumbs_Up,
        r.Review_Date,
        r.Rating,
      ])
      const afterRows = extractedData.after_reviews.map(r => [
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
    } else {
      // Regular mode: standard CSV
      const headers = ['Review_Text', 'User_Name', 'Thumbs_Up', 'Review_Date', 'Rating']
      const rows = extractedData.reviews.map(r => [
        r.Review_Text,
        r.User_Name,
        r.Thumbs_Up,
        r.Review_Date,
        r.Rating,
      ])

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n')

      const blob = new Blob([csvContent], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${extractedData.app_title.replace(/[^a-z0-9]/gi, '_')}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }
  }

  const handleDownloadReport = () => {
    if (!reportHtml) return

    const blob = new Blob([reportHtml], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${extractedData?.app_title.replace(/[^a-z0-9]/gi, '_')}_${selectedMode}_report.html`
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
            <h1 className="text-4xl font-bold text-black">Single App Auditor</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Deep-dive analysis of one Play Store app. Choose a mode first.
          </p>
        </div>

        {/* Credits Card */}
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg px-4 py-3 min-w-[180px]">
          <div className="text-blue-400 font-semibold text-lg">{credits} Credits</div>
          <div className="text-gray-400 text-xs mt-1">Updates after report generation</div>
        </div>
      </div>

      {/* Tool Tabs */}
      <div className="flex gap-2">
        <button className="px-4 py-3 flex items-center gap-2 bg-blue-500 text-white rounded-lg font-medium">
          <Bug className="w-4 h-4" />
          Single App Auditor
        </button>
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
            Pulls Play Store reviews, runs quality filtering, and generates structured AI reports (Bug Hunter / Health Check / Before–After Analysis). You can always download raw data for DIY analysis.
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

      {/* Step 2: Mode Selection */}
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            2
          </div>
          <h2 className="text-2xl font-semibold text-black">Mode Selection</h2>
        </div>

        <div className="ml-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {modes.map((mode) => {
              const isSelected = selectedMode === mode.id
              const isDisabled = !mode.available

              return (
                <button
                  key={mode.id}
                  onClick={() => !isDisabled && handleModeChange(mode.id)}
                  disabled={isDisabled}
                  className={cn(
                    "relative p-5 rounded-lg text-left transition-all",
                    // Selected state
                    isSelected
                      ? "bg-blue-50 border-2 border-blue-500 shadow-md"
                      : // Available but not selected
                      !isDisabled
                      ? "bg-white border border-gray-300 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
                      : // Disabled state
                      "bg-gray-100 border border-dashed border-gray-300 cursor-not-allowed opacity-60"
                  )}
                >
                  {/* Left accent bar for selected state */}
                  {isSelected && (
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-l-lg" />
                  )}

                  {/* Credits badge */}
                  {!isDisabled && (
                    <div className="absolute top-3 right-3">
                      <span className={cn(
                        "text-xs font-medium",
                        isSelected ? "text-black" : "text-gray-600"
                      )}>
                        {mode.credits}
                      </span>
                    </div>
                  )}

                  {/* Coming Soon badge for disabled */}
                  {isDisabled && (
                    <div className="absolute top-3 right-3">
                      <span className="bg-purple-500/20 text-white border border-purple-500/30 text-xs px-2 py-0.5 rounded-full font-medium">
                        Soon
                      </span>
                    </div>
                  )}

                  {/* Content */}
                  <div className="mt-6 space-y-2">
                    <h3 className={cn(
                      "font-semibold text-lg",
                      isSelected
                        ? "text-black font-bold"
                        : isDisabled
                        ? "text-gray-500"
                        : "text-black"
                    )}>
                      {mode.title}
                    </h3>
                    <p className={cn(
                      "text-sm leading-relaxed",
                      isSelected
                        ? "text-gray-900"
                        : isDisabled
                        ? "text-gray-400"
                        : "text-gray-700"
                    )}>
                      {mode.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Step 3: Input Form */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              3
            </div>
            <h2 className="text-2xl font-semibold text-black">Input Form</h2>
          </div>

          {/* Mode Pill */}
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-purple-500/20 text-purple-400 border border-purple-500/30">
              Mode: {selectedMode}
            </span>
          </div>
        </div>

        <div className="ml-12 space-y-4">
          {selectedMode === 'before_after' ? (
            // Before–After Analysis inputs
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
          ) : (
            // Bug Hunter / Health Check / DIY inputs
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Play Store URL */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Play Store URL</label>
                <Input
                  type="url"
                  placeholder="https://play.google.com/store/apps/details?id=..."
                  value={playStoreUrl}
                  onChange={(e) => setPlayStoreUrl(e.target.value)}
                  disabled={isExtracting}
                  className="bg-white text-black border-gray-300"
                />
              </div>

              {/* Max Reviews */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-black">Max Reviews (Total)</label>
                <Input
                  type="number"
                  min="100"
                  max="10000"
                  value={maxReviews}
                  onChange={(e) => setMaxReviews(e.target.value)}
                  disabled={isExtracting}
                  className="bg-white text-black border-gray-300"
                />
              </div>
            </div>
          )}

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

      {/* Step 4: Data Preview (only after extraction) */}
      {extractedData && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              4
            </div>
            <h2 className="text-2xl font-semibold text-black">Data Preview</h2>
          </div>

          <div className="ml-12 space-y-6">
            {selectedMode === 'before_after' && extractedData.before_reviews && extractedData.after_reviews ? (
              // Before–After Analysis: Split stats
              <>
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
              </>
            ) : (
              // Regular mode: Standard stats
              <>
                {/* Summary Statistics */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Total Scraped</div>
                    <div className="text-2xl font-bold text-black">{extractedData.total_scraped}</div>
                    <div className="text-xs text-gray-500">raw reviews pulled</div>
                  </div>
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Clean Reviews</div>
                    <div className="text-2xl font-bold text-black">{extractedData.clean_reviews}</div>
                    <div className="text-xs text-gray-500">used for outputs</div>
                  </div>
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Duplicates</div>
                    <div className="text-2xl font-bold text-black">{extractedData.duplicates}</div>
                    <div className="text-xs text-gray-500">removed</div>
                  </div>
                  <div className="bg-gray-100 rounded-lg p-4 border border-gray-300">
                    <div className="text-sm text-gray-600 mb-1">Quality Score</div>
                    <div className="text-2xl font-bold text-black">{extractedData.quality_score}</div>
                    <div className="text-xs text-gray-500">signal strength</div>
                  </div>
                </div>

                {/* Success Message */}
                <div className="bg-green-100 border border-green-300 rounded-lg p-4 flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <span className="text-green-800 font-medium">
                    Extracted {extractedData.clean_reviews} clean reviews for "{extractedData.app_title}"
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
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Review_Date</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Rating</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Thumbs_Up</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold text-black">Review_Text</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewData.map((row, idx) => (
                          <tr key={idx} className="border-b border-gray-200">
                            <td className="px-4 py-3 text-sm text-gray-700">{row.Review_Date}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.Rating}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.Thumbs_Up}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.Review_Text}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Step 5: Output Options (only after extraction) */}
      {extractedData && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                5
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
                  {selectedMode === 'before_after'
                    ? 'Download merged CSV with Period column (Before/After) for your own analysis.'
                    : 'Download clean, quality-filtered reviews CSV for your own analysis.'}
                </p>
                <Button
                  onClick={handleDownloadCSV}
                  className="w-full bg-green-500 hover:bg-green-600 text-white"
                >
                  <Download className="w-4 h-4 mr-2" />
                  {selectedMode === 'before_after' ? 'Download Combined CSV' : 'Download CSV'}
                </Button>
                <div className="mt-2 text-xs text-gray-600">
                  {selectedMode === 'before_after'
                    ? `FREE - ${(extractedData.before_count || 0) + (extractedData.after_count || 0)} reviews (Before + After)`
                    : 'FREE'}
                </div>
              </div>

              {/* Mode-specific Report Card */}
              <div className="bg-gray-100 border border-gray-300 rounded-lg p-6">
                <h3 className="font-semibold text-lg text-black mb-2">
                  {selectedMode === 'Bug Hunter' 
                    ? 'Bug Hunter Report'
                    : selectedMode === 'Health Check'
                    ? 'Health Check Report'
                    : selectedMode === 'before_after'
                    ? 'Before–After Report'
                    : 'AI Report'}
                </h3>
                <p className="text-sm text-gray-700 mb-4">
                  {selectedMode === 'Bug Hunter' 
                    ? 'Clusters ALL issues from negative reviews for QA prioritization.'
                    : selectedMode === 'Health Check'
                    ? 'App health summary: sentiment, requests, and drivers.'
                    : selectedMode === 'before_after'
                    ? 'Generate Before/After comparison report to measure impact of updates or events.'
                    : 'Generate AI-powered analysis report.'}
                </p>
                {!reportHtml ? (
                  <>
                    <Button
                      onClick={handleGenerateReport}
                      disabled={!canGenerateReport || isGenerating || isZeroCredits(credits)}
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
                          {selectedMode === 'before_after'
                            ? 'Generate Before–After Report'
                            : 'Generate Report'}
                        </>
                      )}
                    </Button>
                    {/* Exact credits display */}
                    {extractedData && (
                      <div className="mt-2 text-xs text-gray-600">
                        {isDatasetExceeded ? (
                          <>This report will use {CREDIT_TIERS[getReportType()].credits + 10} credits (random 2,000 review sample)</>
                        ) : estimatedCredits !== null ? (
                          <>
                            This report will use {estimatedCredits} credits
                            {isLargeDataset && (
                              <span className="text-amber-600 ml-1">(+10 for large dataset)</span>
                            )}
                          </>
                        ) : null}
                      </div>
                    )}
                    {/* Large dataset warning */}
                    {isLargeDataset && extractedData && (
                      <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                        <div className="font-medium mb-1">⚠️ Large dataset detected ({extractedData.clean_reviews.toLocaleString()} reviews)</div>
                        <div>This will cost 10 extra credits. Total: {estimatedCredits} credits</div>
                      </div>
                    )}
                    {/* Dataset exceeded warning - but allow generation */}
                    {isDatasetExceeded && extractedData && (
                      <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded p-2 text-amber-800">
                        <div className="font-medium mb-1">⚠️ Dataset too large ({extractedData.clean_reviews.toLocaleString()} reviews)</div>
                        <div className="mb-2">Report will use a random sample of 2,000 reviews. Use CSV download to analyze all {extractedData.clean_reviews.toLocaleString()} reviews.</div>
                      </div>
                    )}
                    {getLowCreditWarning(credits, getReportType()) && extractedData && (
                      <div className={cn(
                        "mt-2 text-xs",
                        credits === 0 || credits < getCreditsNeeded()
                          ? "text-red-600"
                          : "text-yellow-600"
                      )}>
                        {getLowCreditWarning(credits, getReportType())}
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
                    {isLowCredits(credits) && !isZeroCredits(credits) && hasEnoughCredits(credits, getReportType()) && (
                      <Button
                        onClick={() => window.open('https://example.com/add-credits', '_blank')}
                        className="w-full mt-2 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1"
                      >
                        Add credits
                      </Button>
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
                {/* Only show credits used AFTER report is generated */}
                {creditBreakdown && reportHtml && (
                  <div className="mt-3 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded p-2">
                    <div className="font-medium text-gray-700 mb-1">Credits Used:</div>
                    <div>{formatCreditsUsed(
                      creditBreakdown.base_credits,
                      creditBreakdown.data_size_bucket,
                      creditBreakdown.credits_used,
                      creditBreakdown.report_type
                    )}</div>
                    {creditEstimate && creditEstimate.bucket === 'LARGE' && creditBreakdown.data_size_bucket === 'SMALL' && (
                      <div className="mt-2 text-xs text-amber-600 italic">
                        Note: Backend processed as SMALL dataset ({creditBreakdown.credits_used} credits) instead of estimated LARGE ({estimatedCredits} credits)
              </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report Display (after generation) */}
      {reportHtml && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              6
            </div>
            <h2 className="text-2xl font-semibold text-black">AI Report</h2>
          </div>

          <div className="ml-12">
            {/* Render full HTML report in an iframe to preserve styling */}
            <div className="bg-white rounded-lg border border-gray-300 overflow-hidden" style={{ height: '800px' }}>
              <iframe
                srcDoc={reportHtml}
                className="w-full h-full border-0"
                title="BlitzResearch Report"
                sandbox="allow-same-origin allow-scripts"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
