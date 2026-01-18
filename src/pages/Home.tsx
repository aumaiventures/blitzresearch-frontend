// This file now acts as a wrapper that routes to the appropriate version
// The actual rendering is handled in AppShell.tsx based on VITE_HOME_VARIANT
// This file is kept for backward compatibility

import { HomeV2 } from './HomeV2'

interface HomeProps {
  onNavigate?: (mainNav: string, nestedNav?: string) => void
}

export function Home({ onNavigate }: HomeProps) {
  // Default to V2, but AppShell handles the actual routing
  return <HomeV2 onNavigate={onNavigate} />
  const uspItems = [
    {
      icon: ArrowRight,
      title: 'End-to-end intelligence',
      description: 'From public data to decision-ready insight — in one flow',
    },
    {
      icon: Clock,
      title: 'Minutes, not hours',
      description: 'Skip scrapers, APIs, and manual analysis',
    },
    {
      icon: Layers,
      title: '10+ analysis lenses',
      description: 'Trends, pain points, competition, benchmarks, white space',
    },
    {
      icon: Network,
      title: 'Cross-platform by default',
      description: 'YouTube, Play Store, and Google Maps together',
    },
    {
      icon: Database,
      title: 'Raw data or AI reports',
      description: 'Explore freely. Use credits only for AI synthesis',
    },
  ]

  return (
    <div className="w-full min-h-[calc(100vh-64px)] flex flex-col bg-white">
      <div className="max-w-7xl w-full mx-auto px-8 flex-1 flex flex-col justify-start pt-8 pb-16">
        {/* 1️⃣ Headline + Subheadline */}
        <div className="text-center space-y-3 mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-black leading-tight">
            Public data, turned into insight — in minutes
          </h1>
          <p className="text-base md:text-lg text-gray-600 max-w-3xl mx-auto leading-relaxed">
            Explore public signals across YouTube, the Play Store, and Google Maps. Analyze them across multiple lenses, or generate AI reports when you're ready.
          </p>
        </div>

        {/* 2️⃣ USP Block */}
        <div className="mb-10">
          <h2 className="text-xl font-semibold text-black mb-6 text-center">
            What you can do today
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {uspItems.map((item, idx) => {
              const Icon = item.icon
              return (
                <div
                  key={idx}
                  className="bg-gray-50 border border-gray-200 rounded-lg p-4 hover:border-blue-300 hover:shadow-md transition-all"
                >
                  <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center mb-3">
                    <Icon className="w-4 h-4 text-blue-600" />
                  </div>
                  <h3 className="text-sm font-semibold text-black mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              )
            })}
          </div>
        </div>

        {/* 3️⃣ Core Intelligence Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-16">
          {/* 📱 Play Store Intelligence Card */}
          <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-6 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
            <div className="flex flex-col flex-1">
              <div className="space-y-5 flex-1">
                <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                  <Smartphone className="w-6 h-6 text-blue-400" />
                </div>
                
                <div>
                  <h3 className="text-xl font-semibold text-white mb-2">📱 Play Store Intelligence</h3>
                  <p className="text-sm text-gray-300 leading-relaxed mb-4">
                    Understand your app through real user voices
                  </p>
                </div>

                <ul className="space-y-2.5 text-sm text-gray-300">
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

              <div className="flex flex-col gap-2.5 pt-6 mt-auto border-t border-white/10">
                <Button
                  onClick={() => onNavigate?.('Play Store', 'Single App Auditor')}
                  variant="outline"
                  className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                >
                  <Bug className="w-4 h-4 mr-2" />
                  <span className="text-white">Audit a single app</span>
                </Button>
                <Button
                  onClick={() => onNavigate?.('Play Store', 'App Comparator')}
                  variant="outline"
                  className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                >
                  <GitCompare className="w-4 h-4 mr-2" />
                  <span className="text-white">Compare apps</span>
                </Button>
              </div>
            </div>
          </div>

          {/* 🎥 YouTube Intelligence Card */}
          <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-6 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
            <div className="flex flex-col flex-1">
              <div className="space-y-5 flex-1">
                <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                  <Play className="w-6 h-6 text-blue-400" fill="currentColor" />
                </div>
                
                <div>
                  <h3 className="text-xl font-semibold text-white mb-2">🎥 YouTube Intelligence</h3>
                  <p className="text-sm text-gray-300 leading-relaxed mb-4">
                    Decode what's trending — and why
                  </p>
                </div>

                <ul className="space-y-2.5 text-sm text-gray-300">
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

              <div className="flex flex-col gap-2.5 pt-6 mt-auto border-t border-white/10">
                <Button
                  onClick={() => onNavigate?.('YouTube', 'Trend Spotter')}
                  variant="outline"
                  className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                >
                  <TrendingUp className="w-4 h-4 mr-2" />
                  <span className="text-white">Spot trends</span>
                </Button>
                <Button
                  onClick={() => onNavigate?.('YouTube', 'Pain Point Miner')}
                  variant="outline"
                  className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                >
                  <MessageSquare className="w-4 h-4 mr-2" />
                  <span className="text-white">Mine pain points</span>
                </Button>
                <Button
                  onClick={() => onNavigate?.('YouTube', 'Content DNA Mapper')}
                  variant="outline"
                  className="w-full justify-start border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10 text-white hover:text-blue-400 transition-colors bg-transparent"
                >
                  <Dna className="w-4 h-4 mr-2" />
                  <span className="text-white">Map content DNA</span>
                </Button>
              </div>
            </div>
          </div>

          {/* 📍 Google Maps Intelligence Card */}
          <div className="bg-[#1a1d29] border border-white/10 rounded-xl p-6 hover:border-blue-500/30 transition-all shadow-lg hover:shadow-blue-500/20 flex flex-col h-full">
            <div className="flex flex-col flex-1">
              <div className="space-y-5 flex-1">
                <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                  <MapPin className="w-6 h-6 text-blue-400" />
                </div>
                
                <div>
                  <h3 className="text-xl font-semibold text-white mb-2">📍 Google Maps Intelligence</h3>
                  <p className="text-sm text-gray-300 leading-relaxed mb-4">
                    See markets, density, and white space
                  </p>
                </div>

                <ul className="space-y-2.5 text-sm text-gray-300">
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

              <div className="flex flex-col gap-2.5 pt-6 mt-auto border-t border-white/10">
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

      </div>
    </div>
  )
}
