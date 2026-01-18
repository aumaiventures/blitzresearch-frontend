import { useState, useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { ArrowRight, ChevronRight, Smartphone, Play, MapPin, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface HomeV2CommandProps {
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

export function HomeV2Command({ onNavigate }: HomeV2CommandProps): ReactElement {
  const [showGuidedSetup, setShowGuidedSetup] = useState<DecisionCard | null>(null)
  const [guidedInputs, setGuidedInputs] = useState<Record<string, string>>({})
  const [selectedIndex, setSelectedIndex] = useState<number>(-1)
  const [showSecondary, setShowSecondary] = useState(false) // Collapsed by default
  const paletteRef = useRef<HTMLDivElement>(null)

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
        nestedNav: 'Trend Spotter',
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

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showGuidedSetup) return // Don't handle keys when modal is open
      
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex((prev) => (prev < decisionCards.length - 1 ? prev + 1 : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : decisionCards.length - 1))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        setSelectedIndex((currentIndex) => {
          if (currentIndex >= 0 && currentIndex < decisionCards.length) {
            const card = decisionCards[currentIndex]
            setShowGuidedSetup(card)
            setGuidedInputs({})
            return -1
          }
          return currentIndex
        })
      } else if (e.key === 'Escape') {
        setSelectedIndex(-1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showGuidedSetup])

  // Reset selected index when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        setSelectedIndex(-1)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleCardClick = (card: DecisionCard) => {
    setShowGuidedSetup(card)
    setGuidedInputs({})
    setSelectedIndex(-1)
  }

  const handleInputChange = (label: string, value: string) => {
    setGuidedInputs((prev) => ({
      ...prev,
      [label]: value,
    }))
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
      return
    }

    // Map input labels to tool field names
    const prefillData: Record<string, string> = {}
    
    if (showGuidedSetup.id === 'unhappy-users' || showGuidedSetup.id === 'feature-requests') {
      const appUrl = guidedInputs['Play Store App URL']
      if (appUrl) prefillData.playStoreUrl = appUrl.trim()
    }
    
    if (showGuidedSetup.id === 'trending') {
      const keyword = guidedInputs['Primary keyword or category']
      if (keyword) prefillData.topic = keyword.trim()
    }
    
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
    
    if (showGuidedSetup.id === 'expand-next') {
      const city = guidedInputs['City or area to analyze']
      const category = guidedInputs['Business category']
      if (city && category) {
        prefillData.query = `${category} in ${city}`.trim()
      }
    }

    const context: NavigationContext = {
      decisionText: showGuidedSetup.title,
      mode: showGuidedSetup.route.mode,
      prefillData,
    }

    onNavigate?.(showGuidedSetup.route.mainNav, showGuidedSetup.route.nestedNav, context)
    
    setShowGuidedSetup(null)
    setGuidedInputs({})
  }

  return (
    <div className="w-full min-h-[calc(100vh-64px)] flex flex-col bg-white">
      <div className="max-w-3xl w-full mx-auto px-8 flex-1 flex flex-col justify-center pt-8 pb-12">
        {/* A) HERO */}
        <div className="text-center space-y-2 mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-black leading-tight">
            What are you trying to figure out today?
          </h1>
          <p className="text-lg md:text-xl text-gray-600 max-w-2xl mx-auto">
            Pick a question. We'll pull the right public data and analysis for you.
          </p>
        </div>

        {/* B) COMMAND PALETTE - PRIMARY CHOOSER */}
        <div ref={paletteRef} className="mb-6">
          <div className="bg-white border border-gray-300 rounded-xl shadow-sm overflow-hidden">
            {decisionCards.map((card, index) => (
              <button
                key={card.id}
                onClick={() => handleCardClick(card)}
                onMouseEnter={() => setSelectedIndex(index)}
                className={cn(
                  'w-full text-left px-6 py-4 flex items-center justify-between transition-all',
                  'hover:bg-blue-50/50 border-b border-gray-100 last:border-b-0',
                  selectedIndex === index && 'bg-blue-50 border-l-4 border-l-blue-500'
                )}
              >
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-semibold text-black mb-1">
                    {card.title}
                  </h3>
                  <p className="text-sm text-gray-600 truncate">
                    {card.subtitle}
                  </p>
                </div>
                <ChevronRight 
                  className={cn(
                    'w-5 h-5 text-gray-400 flex-shrink-0 ml-4 transition-transform',
                    selectedIndex === index && 'translate-x-1 text-blue-600'
                  )} 
                />
              </button>
            ))}
          </div>
          
          {/* Keyboard hint */}
          <p className="text-xs text-gray-500 text-center mt-3">
            Use ↑↓ to navigate, Enter to select
          </p>
        </div>

        {/* C) SECONDARY SECTION - "NOT ON THE LIST?" */}
        <div className="border-t border-gray-200 pt-6">
          <button
            onClick={() => setShowSecondary(!showSecondary)}
            className="w-full text-left mb-3"
          >
            <h2 className="text-base font-medium text-gray-700 hover:text-gray-900 transition-colors">
              Not on the list? Explore freely by data source.
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              For custom questions, edge cases, or deeper exploration.
            </p>
          </button>
          
          {showSecondary && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                onClick={() => onNavigate?.('Play Store', 'Bug Hunter')}
                className="flex items-center gap-3 px-4 py-3 rounded-lg border border-gray-200 hover:border-blue-400 hover:bg-blue-50/30 transition-all bg-white"
              >
                <Smartphone className="w-5 h-5 text-gray-600" />
                <span className="text-sm font-medium text-gray-700">Play Store Intelligence</span>
              </button>
              
              <button
                onClick={() => onNavigate?.('YouTube', 'Trend Spotter')}
                className="flex items-center gap-3 px-4 py-3 rounded-lg border border-gray-200 hover:border-blue-400 hover:bg-blue-50/30 transition-all bg-white"
              >
                <Play className="w-5 h-5 text-gray-600" fill="currentColor" />
                <span className="text-sm font-medium text-gray-700">YouTube Intelligence</span>
              </button>
              
              <button
                onClick={() => onNavigate?.('Google Maps', 'Market Mapper')}
                className="flex items-center gap-3 px-4 py-3 rounded-lg border border-gray-200 hover:border-blue-400 hover:bg-blue-50/30 transition-all bg-white"
              >
                <MapPin className="w-5 h-5 text-gray-600" />
                <span className="text-sm font-medium text-gray-700">Google Maps Intelligence</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* GUIDED SETUP MODAL - Same as HomeV2 */}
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

