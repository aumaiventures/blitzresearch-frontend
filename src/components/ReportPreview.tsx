import { useState, useEffect } from 'react'
import { Lock, ChevronDown, ChevronUp, Download, Rocket, Loader2, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ReportType, DataSizeBucket } from '@/lib/credits'
import { CREDIT_TIERS } from '@/lib/credits'
import { useAuth } from '@/contexts/AuthContext'
// SECURITY: MED-F04 - XSS protection for report rendering
// Install DOMPurify: npm install dompurify @types/dompurify
// @ts-ignore - DOMPurify types may not be available until package is installed
import DOMPurify from 'dompurify'

interface PreviewJson {
  count: number
  ratings_distribution?: Record<string, number>
  top_keywords?: string[]
  sample_quotes?: Array<{ text: string; rating?: number }>
  sentiment_breakdown?: {
    positive_pct: number
    neutral_pct: number
    negative_pct: number
  }
  top_issues?: Array<{ label: string }>
  change_summary?: string
  [key: string]: any // Allow additional fields
}

interface ReportPreviewProps {
  // Data
  extractedCount: number
  previewJson: PreviewJson | null
  reportStatus: 'extracted' | 'preview' | 'full'
  reportHtml: string | null
  
  // Actions
  onDownloadCSV: () => void
  downloadCsvLabel?: string
  extraCsvActions?: React.ReactNode
  onGenerateReport: () => void | Promise<void>
  onDownloadPDF?: () => void
  
  // Credits
  credits: number
  estimatedCredits: number | null
  isGenerating: boolean
  canGenerate: boolean
  
  // Errors
  error?: string | null // Error message to show in modal
  
  // Warnings
  isLargeDataset?: boolean
  isDatasetExceeded?: boolean
  
  // Tool-specific config
  toolConfig: {
    toolName: string
    reportType: ReportType
    sections: Array<{
      id: string
      title: string
      previewSection?: boolean // If true, this section shows partial preview
      renderPreview?: (previewJson: PreviewJson, context?: any) => React.ReactNode
    }>
  }
  
  // Optional context for preview rendering
  previewContext?: any
}

export function ReportPreview({
  extractedCount,
  previewJson,
  reportStatus,
  reportHtml,
  onDownloadCSV,
  downloadCsvLabel = 'Download CSV',
  extraCsvActions,
  onGenerateReport,
  onDownloadPDF,
  credits,
  estimatedCredits,
  isGenerating,
  canGenerate,
  error: propError = null,
  isLargeDataset = false,
  isDatasetExceeded = false,
  toolConfig,
  previewContext,
}: ReportPreviewProps) {
  const { userPlan } = useAuth()
  const isFreeTier = userPlan?.tier === 'FREE'
  
  // SECURITY: MED-F04 - Sanitize report HTML to prevent XSS attacks
  // DOMPurify removes dangerous scripts, event handlers, and other XSS vectors
  // while preserving safe HTML content for proper rendering
  const safeReportHtml = reportHtml
    ? (() => {
        try {
          return DOMPurify.sanitize(reportHtml, {
            ADD_TAGS: ['iframe'], // Allow iframes for embedded content
            ADD_ATTR: ['allow', 'sandbox', 'srcDoc'], // Allow iframe attributes
            KEEP_CONTENT: true, // Preserve text content even if tags are removed
            // Allow common safe HTML tags and attributes
            ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'div', 'span', 'style', 'html', 'head', 'body', 'meta', 'title', 'iframe'],
            ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'style', 'class', 'id', 'lang', 'charset', 'name', 'content', 'sandbox', 'allow', 'srcDoc'],
          })
        } catch (e) {
          // Fallback if DOMPurify is not available (should not happen in production)
          console.warn('DOMPurify not available, using basic sanitization')
          return reportHtml.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
        }
      })()
    : null
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(
      toolConfig.sections
        .filter(s => s.previewSection)
        .map(s => s.id)
    )
  )
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [showErrorModal, setShowErrorModal] = useState(false)

  // Show error modal when error prop changes
  useEffect(() => {
    if (propError) {
      setShowErrorModal(true)
    } else {
      setShowErrorModal(false)
    }
  }, [propError])

  const toggleSection = (sectionId: string) => {
    const newExpanded = new Set(expandedSections)
    if (newExpanded.has(sectionId)) {
      newExpanded.delete(sectionId)
    } else {
      newExpanded.add(sectionId)
    }
    setExpandedSections(newExpanded)
  }

  const handleGenerateClick = () => {
    setShowConfirmModal(true)
  }

  const confirmGenerate = async () => {
    setShowConfirmModal(false)
    
    try {
      // Call the parent's generate function
      await Promise.resolve(onGenerateReport())
    } catch (err: any) {
      // Error will be caught by parent and passed as prop
      // This catch is just for safety
      console.error('Error in confirmGenerate:', err)
    }
  }

  const isLocked = reportStatus !== 'full'
  // Use estimatedCredits if available, otherwise fall back to base tier cost from toolConfig
  const creditsNeeded = estimatedCredits !== null ? estimatedCredits : CREDIT_TIERS[toolConfig.reportType].credits
  const insufficientCredits = creditsNeeded > 0 && credits < creditsNeeded
  const isZero = credits === 0
  const showTopUpHint = insufficientCredits || isZero || (credits > 0 && credits <= 20)

  // If full report is generated, show it
  if (safeReportHtml && reportStatus === 'full') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
              3
            </div>
            <h2 className="text-2xl font-semibold text-black">Full AI Report</h2>
          </div>
          {onDownloadPDF && (
            <Button
              onClick={onDownloadPDF}
              className="bg-green-500 hover:bg-green-600 text-white"
            >
              <FileText className="w-4 h-4 mr-2" />
              Download HTML
            </Button>
          )}
        </div>

        <div className="ml-12">
          <div className="bg-white rounded-lg border border-gray-300 overflow-hidden" style={{ height: '800px' }}>
            <iframe
              srcDoc={safeReportHtml}
              className="w-full h-full border-0"
              title="BlitzResearch Report"
              sandbox="allow-same-origin"
            />
          </div>
        </div>
      </div>
    )
  }

  // Show preview with locked sections
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
          3
        </div>
        <h2 className="text-2xl font-semibold text-black">
          Report Preview{previewContext?.appTitle ? `: ${previewContext.appTitle}` : ''}
        </h2>
      </div>

      <div className="ml-12 space-y-4">
        {/* Sticky Top Action Bar */}
        <div className="sticky top-0 z-10 bg-white border border-gray-300 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-600">
                <span className="font-semibold text-gray-900">{extractedCount.toLocaleString()}</span> items extracted
              </div>
              <Button
                onClick={onDownloadCSV}
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                <Download className="w-4 h-4 mr-2" />
                {downloadCsvLabel}
              </Button>
              {extraCsvActions}
            </div>
            <div className="flex items-center gap-4">
              {/* Only show credits for STARTER/PRO users */}
              {!isFreeTier && (
                <>
                  <div className="text-sm text-gray-600">
                    <span className="font-semibold text-blue-600">{credits}</span> credits
                  </div>
                  {insufficientCredits && (
                    <div className="text-xs text-red-600">
                      {isZero
                        ? `You have 0 credits (need ${creditsNeeded})`
                        : `Not enough credits (need ${creditsNeeded}, you have ${credits})`}
                    </div>
                  )}
                  {showTopUpHint && (
                    <a
                      href="https://example.com/add-credits"
                      className="text-xs text-blue-600 hover:underline"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Add credits
                    </a>
                  )}
                </>
              )}
              <Button
                onClick={handleGenerateClick}
                disabled={!canGenerate || isGenerating}
                className="bg-red-500 hover:bg-red-600 text-white disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Rocket className="w-4 h-4 mr-2" />
                    {insufficientCredits
                      ? `Need ${creditsNeeded} credits`
                      : `Unlock full report — ${creditsNeeded} credits`}
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Report Preview Accordion */}
        <div className="space-y-2">
          {toolConfig.sections.map((section) => {
            const isExpanded = expandedSections.has(section.id)
            const isPreviewSection = section.previewSection && previewJson
            const isFullyLocked = !isPreviewSection && isLocked

            return (
              <div key={section.id} className="border border-gray-300 rounded-lg overflow-hidden">
                {/* Section Header */}
                <button
                  onClick={() => !isFullyLocked && toggleSection(section.id)}
                  disabled={isFullyLocked}
                  className={cn(
                    "w-full flex items-center justify-between p-4 transition-colors",
                    isFullyLocked ? "bg-gray-50" : "bg-gray-50 hover:bg-gray-100"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <h3 className="text-lg font-semibold text-gray-900">{section.title}</h3>
                    {isPreviewSection && (
                      <span className="text-xs text-gray-500 bg-gray-200 px-2 py-0.5 rounded">Preview</span>
                    )}
                    {isFullyLocked && (
                      <Lock className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-5 h-5 text-gray-600" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-gray-600" />
                  )}
                </button>

                {/* Section Content */}
                {isExpanded && (
                  <div className="p-4 bg-white border-t border-gray-200 relative">
                    {isPreviewSection && section.renderPreview && previewJson ? (
                      <>
                        {section.renderPreview(previewJson, previewContext)}
                        {/* Fade + Blur for remaining content */}
                        <div className="relative mt-4">
                          <div className="space-y-2 opacity-30 blur-sm pointer-events-none">
                            <div className="h-4 bg-gray-200 rounded w-3/4" />
                            <div className="h-4 bg-gray-200 rounded w-2/3" />
                          </div>
                          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-white/50 to-white pointer-events-none" />
                        </div>
                        {/* Inline CTA */}
                        <div className="mt-4 pt-4 border-t border-gray-200">
                          <Button
                            onClick={handleGenerateClick}
                            disabled={!canGenerate || isGenerating}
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
                                Unlock full report — {creditsNeeded} credits
                              </>
                            )}
                          </Button>
                        </div>
                      </>
                    ) : isFullyLocked ? (
                      <div className="relative">
                        <div className="absolute inset-0 bg-white/70 backdrop-blur-sm z-10 pointer-events-none" />
                        <div className="space-y-3 relative z-0">
                          {[1, 2, 3].map((i) => (
                            <div key={i} className="h-4 bg-gray-200 rounded animate-pulse" style={{ width: `${50 + i * 10}%` }} />
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-xl">
            <h3 className="text-xl font-bold text-black mb-4">Confirm Report Generation</h3>
            <div className="space-y-3 mb-6">
              <p className="text-sm text-gray-600">
                This will generate a full AI report using <span className="font-semibold text-gray-900">{creditsNeeded} credits</span>.
              </p>
              {isLargeDataset && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded p-3 text-amber-800">
                  <div className="font-medium mb-2">⚠️ Large dataset detected</div>
                  <div className="space-y-1">
                    <div>This will cost 10 extra credits. Total: {creditsNeeded} credits</div>
                  </div>
                </div>
              )}
              {isDatasetExceeded && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded p-3 text-amber-800">
                  <div className="font-medium mb-2">⚠️ Dataset too large</div>
                  <div>Report will use a random sample.</div>
                </div>
              )}
              {!isFreeTier && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Current credits:</span>
                    <span className="font-semibold text-gray-900">{credits}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Credits for this report:</span>
                    <span className="font-semibold text-red-600">{creditsNeeded}</span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-gray-300">
                    <span className="text-sm font-medium text-gray-900">Credits after generation:</span>
                    <span className="font-bold text-blue-600">{Math.max(0, credits - creditsNeeded)}</span>
                  </div>
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => setShowConfirmModal(false)}
                variant="outline"
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={confirmGenerate}
                disabled={isGenerating}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  'Confirm & Generate'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Error Modal */}
      {showErrorModal && propError && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start gap-4 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <span className="text-red-600 text-xl">⚠️</span>
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-black mb-2">Error Generating Report</h3>
                <p className="text-sm text-gray-600 whitespace-pre-wrap">{propError}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => {
                  setShowErrorModal(false)
                }}
                className="flex-1 bg-gray-600 hover:bg-gray-700 text-white"
              >
                Close
              </Button>
              {(propError.includes('credits') || propError.includes('Credits') || propError.includes('Insufficient')) ? (
                <Button
                  onClick={() => {
                    setShowErrorModal(false)
                    window.open('https://example.com/add-credits', '_blank')
                  }}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Add Credits
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

