import { useState } from 'react'
import type { ReactElement } from 'react'
import { ArrowRight, ChevronDown, ChevronUp, Smartphone, Play, MapPin, Bug, GitCompare, TrendingUp, MessageSquare, Dna, Map, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface HomeV2Props {
  onNavigate?: (mainNav: string, nestedNav?: string, context?: NavigationContext) => void
}

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

interface DecisionCard {
  id: string
  title: string
  subtitle: string
  route: {
    mainNav: string
    nestedNav: string
    mode?: string
  }
  guidedSetup: {
    subtitle: string
    whatWellDo: string[]
    whatWeNeed: {
      label: string
      placeholder: string
      helperText: string
      required: boolean
      type: 'text' | 'textarea'
    }[]
    whatYoullGet: string[]
  }
}

export function HomeV2({ onNavigate }: HomeV2Props): ReactElement {
  const [showGuidedSetup, setShowGuidedSetup] = useState<DecisionCard | null>(null)
  const [guidedInputs, setGuidedInputs] = useState<Record<string, string>>({})
  const [showSecondary, setShowSecondary] = useState(true) // Show by default to reduce whitespace

  const decisionCards: DecisionCard[] = [
    {
      id: 'unhappy-users',
      title: 'Why are users unhappy with my product?',
      subtitle: 'Cluster thousands of recent reviews to pinpoint what broke — and why.',
      route: {
        mainNav: 'Play Store',
        nestedNav: 'Bug Hunter',
      },
      guidedSetup: {
        subtitle: "We'll analyze recent Play Store reviews to identify the biggest drivers of dissatisfaction.",
        whatWellDo: [
          'Pull recent Play Store reviews',
          'Clean and cluster complaints automatically',
          'Identify top failure themes and regressions',
          'Prepare raw data and an AI-ready summary',
        ],
        whatWeNeed: [
          {
            label: 'Play Store App URL',
            placeholder: 'https://play.google.com/store/apps/details?id=...',
            helperText: "We'll analyze thousands of recent public reviews for this app.",
            required: true,
            type: 'text',
          },
        ],
        whatYoullGet: [
          'Ranked list of top issues and bugs',
          'Severity and frequency breakdown',
          'Option to download raw data',
          'Option to generate a full AI report',
        ],
      },
    },
    {
      id: 'feature-requests',
      title: 'What features are people asking for?',
      subtitle: 'Extract repeated feature requests across hundreds or thousands of reviews.',
      route: {
        mainNav: 'Play Store',
        nestedNav: 'Health Check',
      },
      guidedSetup: {
        subtitle: "We'll extract repeated feature requests and unmet needs from user reviews.",
        whatWellDo: [
          'Pull recent Play Store reviews',
          'Detect feature and improvement requests',
          'Rank requests by frequency and momentum',
          'Prepare structured output for planning',
        ],
        whatWeNeed: [
          {
            label: 'Play Store App URL',
            placeholder: 'https://play.google.com/store/apps/details?id=...',
            helperText: "We'll scan reviews to find what users are repeatedly asking for.",
            required: true,
            type: 'text',
          },
        ],
        whatYoullGet: [
          'Ranked list of feature requests',
          'Supporting review excerpts',
          'Option to download raw data',
          'Option to generate a full AI report',
        ],
      },
    },
    {
      id: 'trending',
      title: "What's about to trend in my category?",
      subtitle: 'Analyze dozens of fast-rising videos and comments to spot early momentum.',
      route: {
        mainNav: 'YouTube',
        nestedNav: 'Format Miner',
        mode: 'topic',
      },
      guidedSetup: {
        subtitle: "We'll analyze recent YouTube videos and comments to surface emerging formats and narratives.",
        whatWellDo: [
          'Scan recent videos in your category',
          'Analyze engagement velocity and comments',
          'Identify rising formats and themes',
          'Summarize early trend signals',
        ],
        whatWeNeed: [
          {
            label: 'Primary keyword or category',
            placeholder: 'e.g., food delivery, fintech apps, personal finance',
            helperText: 'Example: food delivery, fintech apps, personal finance',
            required: true,
            type: 'text',
          },
        ],
        whatYoullGet: [
          'List of fast-rising formats and narratives',
          'Early audience signals from comments',
          'Option to export insights',
          'Option to generate a full AI report',
        ],
      },
    },
    {
      id: 'competitors',
      title: 'How are competitors positioned differently?',
      subtitle: 'Compare review narratives across multiple apps to surface real gaps.',
      route: {
        mainNav: 'Play Store',
        nestedNav: 'App Comparator',
      },
      guidedSetup: {
        subtitle: "We'll compare how similar products are positioned and perceived.",
        whatWellDo: [
          'Pull reviews across multiple competing apps',
          'Compare strengths, weaknesses, and complaints',
          'Highlight positioning differences',
          'Summarize competitive gaps',
        ],
        whatWeNeed: [
          {
            label: 'Your Play Store App URL',
            placeholder: 'https://play.google.com/store/apps/details?id=...',
            helperText: 'Your app for comparison',
            required: true,
            type: 'text',
          },
          {
            label: 'Competitor App URLs',
            placeholder: 'https://play.google.com/store/apps/details?id=... (one per line)',
            helperText: 'Add a few competitors for stronger comparisons. (2-5 recommended)',
            required: false,
            type: 'textarea',
          },
        ],
        whatYoullGet: [
          'Side-by-side comparison of key themes',
          'Differentiation and gaps',
          'Option to download comparison data',
          'Option to generate a full AI report',
        ],
      },
    },
    {
      id: 'expand-next',
      title: 'Where should we expand next?',
      subtitle: 'Map demand, supply, and competition across entire neighborhoods.',
      route: {
        mainNav: 'Google Maps',
        nestedNav: 'Market Mapper',
      },
      guidedSetup: {
        subtitle: "We'll use Google Maps signals to identify underserved areas with high demand.",
        whatWellDo: [
          'Map supply and competitor density',
          'Identify underserved pockets',
          'Rank areas by access and opportunity',
          'Visualize market gaps',
        ],
        whatWeNeed: [
          {
            label: 'City or area to analyze',
            placeholder: 'e.g., Bangalore, Seattle, South Mumbai',
            helperText: 'The geographic area you want to explore',
            required: true,
            type: 'text',
          },
          {
            label: 'Business category',
            placeholder: 'e.g., cafes, gyms, restaurants',
            helperText: 'Example: cafes in Bangalore, gyms in South Mumbai',
            required: true,
            type: 'text',
          },
        ],
        whatYoullGet: [
          'Shortlist of candidate zones',
          'Market density visualization',
          'Option to export location data',
          'Option to generate a full AI report',
        ],
      },
    },
  ]

  const handleCardClick = (card: DecisionCard) => {
    setShowGuidedSetup(card)
    setGuidedInputs({})
  }

  const handleGuidedSetupContinue = () => {
    if (!showGuidedSetup) return

    // Validate required inputs
    const requiredInputs = showGuidedSetup.guidedSetup.whatWeNeed.filter((input) => input.required)
    const allRequiredFilled = requiredInputs.every((input) => {
      const value = guidedInputs[input.label]?.trim()
      return value && value.length > 0
    })

    if (!allRequiredFilled) {
      return // Don't proceed if required fields are missing
    }

    // Map input labels to tool field names
    const prefillData: Record<string, string> = {}
    
    // Decision 1 & 2: Play Store App URL -> playStoreUrl
    if (showGuidedSetup.id === 'unhappy-users' || showGuidedSetup.id === 'feature-requests') {
      const appUrl = guidedInputs['Play Store App URL']
      if (appUrl) prefillData.playStoreUrl = appUrl.trim()
    }
    
    // Decision 3: Keyword/Category -> topic
    if (showGuidedSetup.id === 'trending') {
      const keyword = guidedInputs['Primary keyword or category']
      if (keyword) prefillData.topic = keyword.trim()
    }
    
    // Decision 4: App URLs -> app1Url, app2Url, app3Url
    if (showGuidedSetup.id === 'competitors') {
      const primaryUrl = guidedInputs['Your Play Store App URL']
      const competitorUrls = guidedInputs['Competitor App URLs']
      if (primaryUrl) prefillData.app1Url = primaryUrl.trim()
      if (competitorUrls) {
        const urls = competitorUrls.split('\n').filter(url => url.trim())
        urls.forEach((url, idx) => {
          if (idx === 0) prefillData.app2Url = url.trim()
          if (idx === 1) prefillData.app3Url = url.trim()
        })
      }
    }
    
    // Decision 5: Location & Category -> query (combined)
    if (showGuidedSetup.id === 'expand-next') {
      const city = guidedInputs['City or area to analyze']
      const category = guidedInputs['Business category']
      if (city && category) {
        prefillData.query = `${category} in ${city}`.trim()
      }
    }

    // Create navigation context
    const context: NavigationContext = {
      decisionText: showGuidedSetup.title,
      mode: showGuidedSetup.route.mode,
      prefillData,
    }

    // Navigate to destination tool
    onNavigate?.(showGuidedSetup.route.mainNav, showGuidedSetup.route.nestedNav, context)
    
    // Close guided setup
    setShowGuidedSetup(null)
    setGuidedInputs({})
  }

  const handleInputChange = (label: string, value: string) => {
    setGuidedInputs((prev) => ({
      ...prev,
      [label]: value,
    }))
  }

  return (
    <div className="w-full min-h-[calc(100vh-64px)] flex flex-col bg-white">
      <div className="max-w-7xl w-full mx-auto px-8 flex-1 flex flex-col justify-start pt-4 pb-8">
        {/* A) HERO */}
        <div className="text-center space-y-2 mb-4">
          <h1 className="text-4xl md:text-5xl font-bold text-black leading-tight">
            What are you trying to figure out today?
          </h1>
          <p className="text-lg md:text-xl text-gray-600 max-w-2xl mx-auto">
            Pick a question. We'll pull the right public data and analysis for you.
          </p>
        </div>

        {/* B) DECISION CARDS - GRID LAYOUT */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
          {decisionCards.map((card) => (
            <button
              key={card.id}
              onClick={() => handleCardClick(card)}
              className={cn(
                'text-left p-5 rounded-xl border-2 border-gray-200',
                'hover:border-blue-500 hover:shadow-lg transition-all',
                'bg-white hover:bg-blue-50/30',
                'h-full flex flex-col'
              )}
            >
              <div className="flex-1">
                <h3 className="text-xl font-semibold text-black mb-1.5">
                  {card.title}
                </h3>
                <p className="text-gray-600 text-sm">
                  {card.subtitle}
                </p>
              </div>
              <div className="mt-3 flex items-center text-blue-600">
                <span className="text-sm font-medium">Analyze this</span>
                <ArrowRight className="w-4 h-4 ml-2" />
              </div>
            </button>
          ))}
        </div>

        {/* EXPLORE BY SOURCE - Secondary Section */}
        <div className="border-t border-gray-200 pt-2">
          <div className="mb-2">
            <h2 className="text-lg font-semibold text-gray-900 mb-1">
              Prefer to start from a data source instead of a question?
            </h2>
          </div>
          
          {showSecondary && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Play Store Intelligence Card */}
              <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-5 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
                <div className="flex flex-col flex-1">
                  <div className="space-y-4 flex-1">
                    <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                      <Smartphone className="w-6 h-6 text-blue-400" />
                    </div>
                    
                    <div>
                      <h3 className="text-xl font-semibold text-white mb-2">📱 Play Store Intelligence</h3>
                      <p className="text-sm text-gray-300 leading-relaxed mb-3">
                        Understand your app through real user voices
                      </p>
                    </div>

                    <ul className="space-y-2 text-sm text-gray-300">
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Identify top bugs & crashes from reviews</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Track feature requests & unmet needs</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Benchmark competitors and category leaders</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Measure impact of app updates over time</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-col gap-2 pt-4 mt-auto border-t border-white/10">
                    <Button
                      onClick={() => onNavigate?.('Play Store', 'Bug Hunter')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <Bug className="w-4 h-4 mr-2" />
                      <span className="text-white">Bug Hunter</span>
                    </Button>
                    <Button
                      onClick={() => onNavigate?.('Play Store', 'Health Check')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <Bug className="w-4 h-4 mr-2" />
                      <span className="text-white">Health Check</span>
                    </Button>
                    <Button
                      onClick={() => onNavigate?.('Play Store', 'Before–After Analysis')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <Bug className="w-4 h-4 mr-2" />
                      <span className="text-white">Before–After Analysis</span>
                    </Button>
                    <Button
                      onClick={() => onNavigate?.('Play Store', 'App Comparator')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <GitCompare className="w-4 h-4 mr-2" />
                      <span className="text-white">Compare Apps</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* YouTube Intelligence Card */}
              <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-5 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
                <div className="flex flex-col flex-1">
                  <div className="space-y-4 flex-1">
                    <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                      <Play className="w-6 h-6 text-blue-400" fill="currentColor" />
                    </div>
                    
                    <div>
                      <h3 className="text-xl font-semibold text-white mb-2">🎥 YouTube Intelligence</h3>
                      <p className="text-sm text-gray-300 leading-relaxed mb-3">
                        Decode what's trending — and why
                      </p>
                    </div>

                    <ul className="space-y-2 text-sm text-gray-300">
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Spot viral themes and content formats early</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Extract user complaints from comments</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Understand creator strategies & content DNA</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Track emerging narratives before they peak</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-col gap-2 pt-4 mt-auto border-t border-white/10">
                    <Button
                      onClick={() => onNavigate?.('YouTube', 'Format Miner')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <TrendingUp className="w-4 h-4 mr-2" />
                      <span className="text-white">Format Miner</span>
                    </Button>
                    <Button
                      onClick={() => onNavigate?.('YouTube', 'Audience Signal Miner')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <MessageSquare className="w-4 h-4 mr-2" />
                      <span className="text-white">Audience Signal Miner</span>
                    </Button>
                    <Button
                      onClick={() => onNavigate?.('YouTube', 'Format Miner')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <Dna className="w-4 h-4 mr-2" />
                      <span className="text-white">Format Miner</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Google Maps Intelligence Card */}
              <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-5 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
                <div className="flex flex-col flex-1">
                  <div className="space-y-4 flex-1">
                    <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                      <MapPin className="w-6 h-6 text-blue-400" />
                    </div>
                    
                    <div>
                      <h3 className="text-xl font-semibold text-white mb-2">📍 Google Maps Intelligence</h3>
                      <p className="text-sm text-gray-300 leading-relaxed mb-3">
                        See markets, density, and white space
                      </p>
                    </div>

                    <ul className="space-y-2 text-sm text-gray-300">
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Map supply and competitor density by area</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Identify underserved neighborhoods</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Compare locations visually</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>Discover expansion and opportunity zones</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-col gap-2 pt-4 mt-auto border-t border-white/10">
                    <Button
                      onClick={() => onNavigate?.('Google Maps', 'Market Mapper')}
                      variant="outline"
                      className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                    >
                      <Map className="w-4 h-4 mr-2" />
                      <span className="text-white">Map a market</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* GUIDED SETUP MODAL */}
      {showGuidedSetup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-xl p-8 max-w-2xl w-full shadow-xl my-8">
            <h2 className="text-2xl font-bold text-black mb-2">
              Here's how we'll answer this
            </h2>
            <p className="text-gray-600 mb-8">
              {showGuidedSetup.guidedSetup.subtitle}
            </p>

            {/* SECTION A - WHAT WE'LL DO */}
            <div className="mb-8">
              <h3 className="text-lg font-semibold text-black mb-4">What we'll do</h3>
              <ul className="space-y-2">
                {showGuidedSetup.guidedSetup.whatWellDo.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                    <span className="text-gray-700">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* SECTION B - WHAT WE NEED FROM YOU */}
            <div className="mb-8">
              <h3 className="text-lg font-semibold text-black mb-4">What we need from you</h3>
              <div className="space-y-4">
                {showGuidedSetup.guidedSetup.whatWeNeed.map((input, idx) => (
                  <div key={idx}>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {input.label}
                      {input.required && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    {input.type === 'textarea' ? (
                      <textarea
                        value={guidedInputs[input.label] || ''}
                        onChange={(e) => handleInputChange(input.label, e.target.value)}
                        placeholder={input.placeholder}
                        rows={4}
                        className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white text-black focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                    ) : (
                      <Input
                        type="text"
                        value={guidedInputs[input.label] || ''}
                        onChange={(e) => handleInputChange(input.label, e.target.value)}
                        placeholder={input.placeholder}
                        className="w-full"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && showGuidedSetup.guidedSetup.whatWeNeed.length === 1) {
                            handleGuidedSetupContinue()
                          }
                        }}
                        autoFocus={idx === 0}
                      />
                    )}
                    <p className="text-xs text-gray-500 mt-1">{input.helperText}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* SECTION C - WHAT YOU'LL GET */}
            <div className="mb-8">
              <h3 className="text-lg font-semibold text-black mb-4">What you'll get</h3>
              <ul className="space-y-2">
                {showGuidedSetup.guidedSetup.whatYoullGet.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span className="text-gray-700">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* SCALE TRUST LINE */}
            <div className="mb-8 p-4 bg-blue-50 rounded-lg border border-blue-100">
              <p className="text-sm text-gray-600 italic text-center">
                We'll analyze thousands of recent public signals and summarize the biggest patterns.
              </p>
            </div>

            {/* CTAs */}
            <div className="flex gap-3">
              <Button
                onClick={handleGuidedSetupContinue}
                disabled={
                  !showGuidedSetup.guidedSetup.whatWeNeed
                    .filter((input) => input.required)
                    .every((input) => guidedInputs[input.label]?.trim())
                }
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                Continue to analysis
              </Button>
              <Button
                onClick={() => {
                  setShowGuidedSetup(null)
                  setGuidedInputs({})
                }}
                variant="outline"
                className="flex-1"
              >
                Back
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
