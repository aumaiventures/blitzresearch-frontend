import { useState, useEffect } from 'react'
import { Bug, Zap, Download, Rocket, CheckCircle, Loader2, Calendar, HelpCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlReport } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, ReportType, formatCreditsUsed, estimateCredits, getExactCreditEstimate, DataSizeBucket } from '@/lib/credits'
import { extractReviews, generateReport, type Review, type RatingDistribution } from '@/lib/api'
import { ReportPreview } from '@/components/ReportPreview'
import { bugHunterConfig } from '@/lib/reportPreviewConfigs'
import { generateBugHunterPreview, type PreviewJson } from '@/lib/previewUtils'
import { UsageIndicator } from '@/components/UsageIndicator'
import { hasReachedLimit, isFreeExtractionLimitReached, isFreeReportLimitReached, isProTier } from '@/lib/tiers'
import { BugHunterSchedulerModal } from '@/components/BugHunterSchedulerModal'
import { LockedFeature } from '@/components/LockedFeature'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
  fromOnboarding?: boolean
}

interface BugHunterProps {
  navigationContext?: NavigationContext | null
}

function InputTooltip() {
  const [show, setShow] = useState(false)
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        className="text-muted-foreground hover:text-foreground rounded p-0.5"
        aria-label="Input help"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {show && (
        <span
          className="absolute left-0 top-full z-10 mt-1 w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          role="tooltip"
        >
          Paste a store link or paste raw review text. We&apos;ll detect the type.
        </span>
      )}
    </span>
  )
}

export function BugHunter({ navigationContext }: BugHunterProps = {}) {
  const { token, credits, setCredits, userPlan, refreshUserPlan } = useAuth()
  // Mode is fixed to bug_hunter
  const selectedMode = 'Bug Hunter'
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showBugHunterSchedulerModal, setShowBugHunterSchedulerModal] = useState(false)
  
  // Form data
  const [playStoreUrl, setPlayStoreUrl] = useState('')
  const [maxReviews, setMaxReviews] = useState('2000') // Default to 2000
  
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

  // If user came from Settings -> Create schedule, auto-open scheduler modal
  useEffect(() => {
    const flag = localStorage.getItem('blitz_open_schedule')
    if (flag === 'bug_hunter' && isProTier(userPlan)) {
      localStorage.removeItem('blitz_open_schedule')
      setShowBugHunterSchedulerModal(true)
    }
  }, [userPlan])
  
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

  // Get report type - fixed to QUICK for Bug Hunter
  const getReportType = (): ReportType => 'QUICK' // 10 credits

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
  // Use estimatedCredits if available, otherwise fall back to base tier cost
  const creditsNeeded = estimatedCredits !== null ? estimatedCredits : CREDIT_TIERS[getReportType()].credits
  
  // For FREE tier: check if AI report limit is reached
  const freeExtractionLimitReached = isFreeExtractionLimitReached(userPlan)
  const freeReportLimitReached = isFreeReportLimitReached(userPlan)
  
  const canGenerateReport = extractedData && 
    credits >= creditsNeeded && 
    !isZeroCredits(credits) &&
    !freeReportLimitReached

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

    const maxRevs = parseInt(maxReviews, 10)
    if (isNaN(maxRevs) || maxRevs < 100 || maxRevs > 10000) {
      setError('Max reviews must be between 100 and 10,000')
      return
    }

    setError(null)
    setIsExtracting(true)

    try {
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
      
      // Generate preview data
      const reviewsForPreview = response.reviews.map(r => ({
        rating: r.Rating,
        review_text: r.Review_Text,
      }))
      const preview = generateBugHunterPreview(reviewsForPreview, response.app_title)
      setPreviewJson(preview)
      setReportStatus('preview')
      refreshUserPlan()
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
      // Bucket reviews
      const { oneStar, mixed, fiveStar } = bucketReviews(extractedData.reviews)

      // Prepare payload - fixed to bug_hunter mode
      const payload = {
        token,
        app_name: extractedData.app_title,
        total_reviews: extractedData.clean_reviews,
        analysis_mode: 'bug_hunter' as const,
        report_type: getReportType(), // QUICK (10 credits)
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
      await refreshUserPlan()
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

  const EXAMPLE_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.zepto.app'
  const isFirstRunFromOnboarding = Boolean(
    navigationContext?.fromOnboarding && !userPlan?.first_extraction_done
  )

  const handleTryWithSampleDataClick = () => {
    setPlayStoreUrl(EXAMPLE_PLAY_STORE_URL)
    setError(null)
    const maxRevs = parseInt(maxReviews, 10)
    if (!token || isNaN(maxRevs) || maxRevs < 100 || maxRevs > 10000) return
    setError(null)
    setIsExtracting(true)
    extractReviews(token, EXAMPLE_PLAY_STORE_URL, maxRevs)
      .then((response) => {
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
        const reviewsForPreview = response.reviews.map((r) => ({
          rating: r.Rating,
          review_text: r.Review_Text,
        }))
        setPreviewJson(generateBugHunterPreview(reviewsForPreview, response.app_title))
        setReportStatus('preview')
        refreshUserPlan()
      })
      .catch((err) => {
        if (err instanceof Error) setError(err.message || 'Extraction failed.')
        else setError('An unexpected error occurred.')
      })
      .finally(() => setIsExtracting(false))
  }

  const handleDownloadReport = () => {
    if (!reportHtml) return

    const blob = new Blob([reportHtml], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${extractedData?.app_title.replace(/[^a-z0-9]/gi, '_')}_bug_hunter_report.html`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }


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
            <h1 className="text-4xl font-bold text-black">Bug Hunter</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Find ALL bugs/issues and cluster complaints for QA prioritization.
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
            Pulls recent Play Store reviews, filters noise, and clusters negative feedback into issue themes so you can prioritize fixes fast. You can always download raw data for DIY analysis.
          </p>
        </div>
      </div>

      {/* First-run from onboarding: example + Try with sample */}
      {isFirstRunFromOnboarding && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 space-y-3">
          <p className="text-sm font-medium text-black">
            Try your first extraction with a sample app:
          </p>
          <p className="text-xs text-muted-foreground font-mono break-all">
            {EXAMPLE_PLAY_STORE_URL}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleTryWithSampleDataClick}
            disabled={isExtracting}
          >
            {isExtracting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Extracting…
              </>
            ) : (
              'Try with sample data'
            )}
          </Button>
        </div>
      )}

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
            <div className="space-y-2">
              <label className="text-sm font-medium text-black inline-flex items-center gap-1">
                Play Store URL
                <InputTooltip />
              </label>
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
                disabled={isExtracting || !playStoreUrl.trim() || freeExtractionLimitReached}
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

          {/* Schedule Weekly Button (Pro only) */}
          <div className="mt-4">
            {isProTier(userPlan) ? (
              <Button
                onClick={() => setShowBugHunterSchedulerModal(true)}
                className="bg-blue-600 hover:bg-blue-700 text-white shadow-lg px-6 py-3 rounded-full flex items-center gap-2"
              >
                <Calendar className="w-5 h-5" />
                Schedule weekly
              </Button>
            ) : (
              <div className="text-sm text-gray-500">
                Schedule weekly is available for Pro users only
              </div>
            )}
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
                Extracted {extractedData.clean_reviews} clean reviews for "{extractedData.app_title}"
              </span>
            </div>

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
                    {extractedData.reviews.slice(0, 10).map((row, idx) => (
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
          extractedCount={extractedData.clean_reviews}
          previewJson={previewJson}
          reportStatus={reportStatus}
          reportHtml={reportHtml}
          onDownloadCSV={handleDownloadCSV}
          onGenerateReport={handleGenerateReport}
          error={error}
          onDownloadPDF={reportStatus === 'full' ? handleDownloadReport : undefined}
          credits={credits}
          estimatedCredits={estimatedCredits}
          isGenerating={isGenerating}
          canGenerate={canGenerateReport && !isZeroCredits(credits) && !freeReportLimitReached}
          isLargeDataset={isLargeDataset}
          isDatasetExceeded={isDatasetExceeded}
          toolConfig={bugHunterConfig}
          previewContext={{ appTitle: extractedData.app_title }}
        />
      )}

      {/* Bug Hunter Scheduler Modal */}
      <BugHunterSchedulerModal
        isOpen={showBugHunterSchedulerModal}
        onClose={() => setShowBugHunterSchedulerModal(false)}
        onSuccess={() => {
          // Success state handles dismissal
        }}
        initialAppUrl={playStoreUrl}
        reportType={getReportType()}
      />
    </div>
  )
}

