import { useState, useEffect } from 'react'
import { GitCompare, Download, Rocket, CheckCircle, Loader2, FileDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, markdownToHtmlReport } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getLowCreditWarning, hasEnoughCredits, isZeroCredits, isLowCredits, CREDIT_TIERS, formatCreditsUsed, DataSizeBucket, ReportType } from '@/lib/credits'
import { 
  extractReviews, 
  generateComparisonReport, 
  type Review, 
  type RatingDistribution,
  type AppComparatorApp
} from '@/lib/api'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface AppComparatorProps {
  navigationContext?: NavigationContext | null
}

interface ExtractedAppData {
  reviews: Review[]
  app_title: string
  global_stats: RatingDistribution
  sample_stats: RatingDistribution
  total_scraped: number
  clean_reviews: number
  duplicates: number
  quality_score: number
}

export function AppComparator({ navigationContext }: AppComparatorProps = {}) {
  const { token, credits, setCredits } = useAuth()
  const [selectedMode, setSelectedMode] = useState<string>('2-App')
  const [isExtracting, setIsExtracting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  // Form data
  const [maxReviewsPerApp, setMaxReviewsPerApp] = useState('2000')
  const [app1Url, setApp1Url] = useState('')
  const [app2Url, setApp2Url] = useState('')
  const [app3Url, setApp3Url] = useState('')

  // Auto-fill from navigation context
  useEffect(() => {
    if (navigationContext?.prefillData) {
      const { prefillData } = navigationContext
      
      // Pre-fill app URLs
      if (prefillData.app1Url) {
        setApp1Url(prefillData.app1Url)
      }
      if (prefillData.app2Url) {
        setApp2Url(prefillData.app2Url)
        // Auto-select 2-App mode if we have 2 apps
        if (!prefillData.app3Url) {
          setSelectedMode('2-App')
        }
      }
      if (prefillData.app3Url) {
        setApp3Url(prefillData.app3Url)
        // Auto-select 3-App mode if we have 3 apps
        setSelectedMode('3-App')
      }
    }
  }, [navigationContext])
  
  // Extracted data - array of apps
  const [extractedApps, setExtractedApps] = useState<ExtractedAppData[]>([])
  
  // Report data
  const [reportHtml, setReportHtml] = useState<string | null>(null)
  const [creditBreakdown, setCreditBreakdown] = useState<{
    base_credits?: number
    data_size_bucket?: DataSizeBucket
    credits_used?: number
    report_type?: ReportType
  } | null>(null)

  const modes = [
    {
      id: '2-App',
      title: '2-App Comparison',
      description: 'Compare two apps side-by-side with AI analysis.',
      available: true,
      credits: `${CREDIT_TIERS.DEEP.credits}-${CREDIT_TIERS.DEEP.credits + 10}cr`,
    },
    {
      id: '3-App',
      title: '3-App Comparison',
      description: 'Compare three apps side-by-side with AI analysis.',
      available: true,
      credits: `${CREDIT_TIERS.DEEP.credits}-${CREDIT_TIERS.DEEP.credits + 10}cr`,
    },
  ]

  const chips = ['Product', 'Strategy', 'Marketing']

  // App Comparator is always DEEP (20 credits)
  // For comparison, we don't know exact count before generation, so check for base + large
  const canGenerateReport = extractedApps.length > 0 && hasEnoughCredits(credits, 'DEEP', true) && !isZeroCredits(credits)
  
  const getCreditsNeeded = (): string => {
    // Show range since we don't know exact count before generation
    return `${CREDIT_TIERS.DEEP.credits}-${CREDIT_TIERS.DEEP.credits + 10}`
  }

  // Bucket reviews by rating
  const bucketReviews = (reviews: Review[]) => {
    const negative = reviews.filter(r => r.Rating <= 2)
    const mixed = reviews.filter(r => r.Rating === 3)
    const positive = reviews.filter(r => r.Rating >= 4)
    return { negative, mixed, positive }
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

    // Validate URLs based on mode
    const urls: string[] = []
    if (selectedMode === '2-App') {
      if (!app1Url.trim() || !app2Url.trim()) {
        setError('Please enter both app URLs')
        return
      }
      urls.push(app1Url.trim(), app2Url.trim())
    } else if (selectedMode === '3-App') {
      if (!app1Url.trim() || !app2Url.trim() || !app3Url.trim()) {
        setError('Please enter all three app URLs')
        return
      }
      urls.push(app1Url.trim(), app2Url.trim(), app3Url.trim())
    }

    const maxRevs = parseInt(maxReviewsPerApp, 10)
    if (isNaN(maxRevs) || maxRevs < 100 || maxRevs > 2000) {
      setError('Max reviews per app must be between 100 and 2,000')
      return
    }

    setError(null)
    setIsExtracting(true)
    setExtractedApps([])
    setReportHtml(null)

    try {
      // Extract reviews for each app sequentially
      const extracted: ExtractedAppData[] = []
      
      for (let i = 0; i < urls.length; i++) {
        const url = urls[i]
        const response = await extractReviews(token, url, maxRevs)
        
        const sampleDistribution = calculateSampleDistribution(response.reviews)
        
        extracted.push({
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
      
      setExtractedApps(extracted)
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
          setError('No reviews found for one or more apps. Try different apps or increase max reviews.')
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
    if (!token || extractedApps.length === 0) return

    if (!hasEnoughCredits(credits, 'DEEP')) {
      setError(`Insufficient credits. Need ${CREDIT_TIERS.DEEP.credits} credits (you have ${credits}).`)
      return
    }

    setError(null)
    setIsGenerating(true)

    try {
      // Prepare apps data for backend
      const apps: AppComparatorApp[] = extractedApps.map(app => {
        const { negative, mixed, positive } = bucketReviews(app.reviews)
        
        return {
          name: app.app_title,
          total_reviews: app.clean_reviews,
          global_rating_distribution: app.global_stats,
          sample_rating_distribution: app.sample_stats,
          negative_reviews: negative.map(({ Review_Text, User_Name, Thumbs_Up, Review_Date, Rating }) => ({ 
            Review_Text, 
            User_Name, 
            Thumbs_Up, 
            Review_Date,
            Rating
          })),
          mixed_reviews: mixed.map(({ Review_Text, User_Name, Thumbs_Up, Review_Date, Rating }) => ({ 
            Review_Text, 
            User_Name, 
            Thumbs_Up, 
            Review_Date,
            Rating
          })),
          positive_reviews: positive.map(({ Review_Text, User_Name, Thumbs_Up, Review_Date, Rating }) => ({ 
            Review_Text, 
            User_Name, 
            Thumbs_Up, 
            Review_Date,
            Rating
          })),
        }
      })

      const payload = {
        token,
        apps,
        report_type: 'DEEP' as const, // 20 credits
      }

      const response = await generateComparisonReport(payload)
      
      // Convert markdown to HTML and wrap in full HTML template
      const htmlReport = markdownToHtmlReport(
        response.report,
        extractedApps.map(a => a.app_title).join(' vs '),
        extractedApps.reduce((sum, a) => sum + a.clean_reviews, 0),
        undefined,
        extractedApps.reduce((sum, a) => sum + a.total_scraped, 0),
        undefined, // No global stats for comparison
        undefined  // No sample stats for comparison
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
    } catch (err) {
      if (err instanceof Error) {
        if (err.message.includes('Invalid token')) {
          setError('Invalid token. Please log in again.')
        } else if (err.message.includes('Insufficient credits')) {
          setError(err.message)
        } else if (err.message.includes('Invalid request')) {
          setError('Invalid request for report generation. Please try again.')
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
    if (extractedApps.length === 0) return

    // Merge all reviews with App Name column
    const mergedReviews = extractedApps.flatMap(app => 
      app.reviews.map(review => ({
        'App Name': app.app_title,
        'Review Date': review.Review_Date,
        'Rating': review.Rating,
        'Thumbs Up': review.Thumbs_Up,
        'Review Text': review.Review_Text,
        'User Name': review.User_Name,
      }))
    )

    // Convert to CSV
    const headers = Object.keys(mergedReviews[0])
    const csvRows = [
      headers.join(','),
      ...mergedReviews.map(row => 
        headers.map(header => {
          const value = row[header as keyof typeof row]
          return typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : value
        }).join(',')
      )
    ]

    const csvContent = csvRows.join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `app_comparison_${extractedApps.map(a => a.app_title.replace(/[^a-z0-9]/gi, '_')).join('_vs_')}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleDownloadReport = () => {
    if (!reportHtml) return

    const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `comparison_report_${extractedApps.map(a => a.app_title.replace(/[^a-z0-9]/gi, '_')).join('_vs_')}.html`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const totalReviewsExtracted = extractedApps.reduce((sum, app) => sum + app.clean_reviews, 0)
  const avgReviewsPerApp = extractedApps.length > 0 ? Math.round(totalReviewsExtracted / extractedApps.length) : 0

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
            <GitCompare className="w-6 h-6 text-blue-400" />
            <h1 className="text-4xl font-bold text-black">App Comparator</h1>
          </div>

          {/* Subtitle */}
          <p className="text-black text-lg">
            Compare 2 or 3 Play Store apps side-by-side. Choose a mode first.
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
        <button className="px-4 py-3 flex items-center gap-2 bg-gray-800 text-gray-400 hover:text-white rounded-lg transition-colors">
          <GitCompare className="w-4 h-4" />
          App Comparator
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
            Compare 2 or 3 Play Store apps side-by-side to understand competitive gaps, strengths, weaknesses, and user-perceived differentiation.
          </p>
          <p className="text-black mb-4">
            Used by Product, Strategy, and Marketing teams.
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
          <p className="text-black mb-4">Choose how many apps you want to compare.</p>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {modes.map((mode) => {
              const isSelected = selectedMode === mode.id
              const isDisabled = !mode.available

              return (
                <button
                  key={mode.id}
                  onClick={() => !isDisabled && setSelectedMode(mode.id)}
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
                        {mode.credits === 0 ? 'FREE' : `${mode.credits}cr`}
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
          <div className="bg-[#1a1d29] rounded-lg p-6 border border-white/10 space-y-4">
            {/* Max Reviews Per App */}
            <div className="space-y-2">
              <label htmlFor="maxReviewsPerApp" className="text-sm font-medium text-white">Max Reviews per App</label>
              <Input
                id="maxReviewsPerApp"
                type="number"
                value={maxReviewsPerApp}
                onChange={(e) => setMaxReviewsPerApp(e.target.value)}
                placeholder="e.g., 2000"
                min="100"
                max="2000"
                className="bg-[#0f1117]/60 border-white/10 text-white placeholder:text-gray-400 focus-visible:ring-blue-500/50 focus-visible:border-blue-500/50 h-12"
              />
            </div>

            {/* App URLs */}
            <div className="space-y-2">
              <label htmlFor="app1Url" className="text-sm font-medium text-white">Play Store App 1 URL</label>
              <Input
                id="app1Url"
                type="text"
                value={app1Url}
                onChange={(e) => setApp1Url(e.target.value)}
                placeholder="e.g., https://play.google.com/store/apps/details?id=com.example.app1"
                className="bg-[#0f1117]/60 border-white/10 text-white placeholder:text-gray-400 focus-visible:ring-blue-500/50 focus-visible:border-blue-500/50 h-12"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="app2Url" className="text-sm font-medium text-white">Play Store App 2 URL</label>
              <Input
                id="app2Url"
                type="text"
                value={app2Url}
                onChange={(e) => setApp2Url(e.target.value)}
                placeholder="e.g., https://play.google.com/store/apps/details?id=com.example.app2"
                className="bg-[#0f1117]/60 border-white/10 text-white placeholder:text-gray-400 focus-visible:ring-blue-500/50 focus-visible:border-blue-500/50 h-12"
              />
            </div>

            {(selectedMode === '3-App') && (
              <div className="space-y-2">
                <label htmlFor="app3Url" className="text-sm font-medium text-white">Play Store App 3 URL</label>
                <Input
                  id="app3Url"
                  type="text"
                  value={app3Url}
                  onChange={(e) => setApp3Url(e.target.value)}
                  placeholder="e.g., https://play.google.com/store/apps/details?id=com.example.app3"
                  className="bg-[#0f1117]/60 border-white/10 text-white placeholder:text-gray-400 focus-visible:ring-blue-500/50 focus-visible:border-blue-500/50 h-12"
                />
              </div>
            )}

            {error && (
              <div className="text-red-400 text-sm text-center p-2 bg-red-900/20 border border-red-700/50 rounded">
                {error}
              </div>
            )}

            <Button
              onClick={handleExtract}
              className="w-full bg-gradient-to-r from-blue-500 via-cyan-500 to-emerald-500 hover:from-blue-600 hover:via-cyan-600 hover:to-emerald-600 text-white font-medium py-3 rounded-lg shadow-lg shadow-blue-500/30 transition-all"
              disabled={isExtracting}
            >
              {isExtracting ? (
                <span className="flex items-center">
                  <Loader2 className="animate-spin mr-2" />
                  Extracting reviews...
                </span>
              ) : (
                <>
                  <Rocket className="w-4 h-4 mr-2" fill="currentColor" />
                  Extract Data (FREE)
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Step 4: Data Preview (Conditional) */}
      {extractedApps.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              4
            </div>
            <h2 className="text-2xl font-semibold text-black">Data Preview</h2>
          </div>

          <div className="ml-12 space-y-4">
            <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg flex items-center gap-2">
              <CheckCircle className="w-5 h-5" />
              <span>Extracted data for {extractedApps.length} app{extractedApps.length > 1 ? 's' : ''} successfully</span>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
              <div className="bg-[#1a1d29] p-4 rounded-lg border border-white/10">
                <p className="text-gray-400 text-sm">Total Apps Compared</p>
                <p className="text-white font-semibold text-lg">{extractedApps.length}</p>
              </div>
              <div className="bg-[#1a1d29] p-4 rounded-lg border border-white/10">
                <p className="text-gray-400 text-sm">Total Reviews Extracted</p>
                <p className="text-white font-semibold text-lg">{totalReviewsExtracted}</p>
              </div>
              <div className="bg-[#1a1d29] p-4 rounded-lg border border-white/10">
                <p className="text-gray-400 text-sm">Avg Reviews per App</p>
                <p className="text-white font-semibold text-lg">{avgReviewsPerApp}</p>
              </div>
            </div>

            {/* Preview Tables */}
            <div className="space-y-4">
              {extractedApps.map((app, index) => (
                <details key={index} className="bg-[#1a1d29] rounded-lg border border-white/10 overflow-hidden">
                  <summary className="px-6 py-4 cursor-pointer text-white font-medium hover:bg-[#0f1117] transition-colors">
                    {app.app_title} - {app.clean_reviews} reviews
                  </summary>
                  <div className="px-6 py-4 border-t border-white/10">
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-white/10">
                        <thead className="bg-[#0f1117]">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Review Date</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Rating</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Thumbs Up</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Review Text</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {app.reviews.slice(0, 5).map((review, idx) => (
                            <tr key={idx}>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{review.Review_Date}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{review.Rating}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{review.Thumbs_Up}</td>
                              <td className="px-6 py-4 text-sm text-gray-300 max-w-xs truncate">{review.Review_Text}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Step 5: Output Options (Conditional) */}
      {extractedApps.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              5
            </div>
            <h2 className="text-2xl font-semibold text-black">Output Options</h2>
          </div>

          <div className="ml-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* DIY Analysis Card */}
            <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-6 relative group">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-semibold text-white">📥 DIY Analysis</h3>
                  <span className="text-green-400 font-bold text-lg">FREE</span>
                </div>
                <p className="text-gray-300 text-sm">
                  Download merged review data and analyze manually.
                </p>
                <Button
                  onClick={handleDownloadCSV}
                  variant="outline"
                  className="w-full justify-center border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download Merged CSV
                </Button>
              </div>
            </div>

            {/* AI Report Card */}
            <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-6 relative group">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-semibold text-white">
                    {selectedMode === '2-App' ? '🧠 2-App Comparison Report' : '🧠 3-App Comparison Report'}
                  </h3>
                  <span className="text-red-400 font-bold text-lg">{getCreditsNeeded()} Credits</span>
                </div>
                <p className="text-gray-300 text-sm">
                  AI-powered side-by-side comparison analysis.
                </p>

                {reportHtml ? (
                  <Button
                    onClick={handleDownloadReport}
                    className="w-full bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white font-medium py-3 rounded-lg shadow-lg shadow-green-500/30 transition-all"
                  >
                    <FileDown className="w-4 h-4 mr-2" />
                    Download Comparison Report
                  </Button>
                ) : (
                  <Button
                    onClick={handleGenerateReport}
                    className="w-full bg-gradient-to-r from-blue-500 via-cyan-500 to-emerald-500 hover:from-blue-600 hover:via-cyan-600 hover:to-emerald-600 text-white font-medium py-3 rounded-lg shadow-lg shadow-blue-500/30 transition-all"
                    disabled={isGenerating || !canGenerateReport || isZeroCredits(credits)}
                  >
                    {isGenerating ? (
                      <span className="flex items-center">
                        <Loader2 className="animate-spin mr-2" />
                        Generating Report...
                      </span>
                    ) : (
                      <>
                        <Rocket className="w-4 h-4 mr-2" fill="currentColor" />
                        Generate Report
                      </>
                    )}
                  </Button>
                )}
                <div className="mt-2 text-xs text-gray-400 text-center">
                  {reportHtml ? (
                    creditBreakdown ? (
                      <div className="space-y-1">
                        <div>Credits Used: {formatCreditsUsed(
                          creditBreakdown.base_credits,
                          creditBreakdown.data_size_bucket,
                          creditBreakdown.credits_used,
                          creditBreakdown.report_type
                        )}</div>
                      </div>
                    ) : null
                  ) : (
                    <>
                      {getCreditsNeeded()} credits (depends on total reviews)
                      <div className="mt-1 text-xs text-gray-500">
                        Base: {CREDIT_TIERS.DEEP.credits} credits, +10 for large datasets
                      </div>
                    </>
                  )}
                </div>
                {getLowCreditWarning(credits, 'DEEP') && extractedApps.length > 0 && (
                  <div className={cn(
                    "mt-2 text-xs text-center",
                    credits === 0 || credits < CREDIT_TIERS.DEEP.credits
                      ? "text-red-400"
                      : "text-yellow-400"
                  )}>
                    {getLowCreditWarning(credits, 'DEEP')}
                  </div>
                )}
                {isZeroCredits(credits) && (
                  <Button className="w-full mt-2 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1">
                    Top up credits
                  </Button>
                )}
                {isLowCredits(credits) && !isZeroCredits(credits) && hasEnoughCredits(credits, 'DEEP') && (
                  <Button className="w-full mt-2 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1">
                    Top up credits
                  </Button>
                )}
                {error && (
                  <div className="text-red-400 text-sm text-center p-2 bg-red-900/20 border border-red-700/50 rounded">
                    {error}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 6: Report Display (Conditional) */}
      {reportHtml && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              6
            </div>
            <h2 className="text-2xl font-semibold text-black">Comparison Report</h2>
          </div>

          <div className="ml-12">
            <div className="bg-white rounded-lg border border-gray-300 overflow-hidden" style={{ height: '800px' }}>
              <iframe
                srcDoc={reportHtml}
                className="w-full h-full border-0"
                title="BlitzResearch Comparison Report"
                sandbox="allow-same-origin allow-scripts"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

