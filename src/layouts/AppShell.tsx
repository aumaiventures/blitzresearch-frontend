import { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar'
import { TopBar } from '@/components/TopBar'
import { ApiKeyReminderModal } from '@/components/ApiKeyReminderModal'
import { HomeLegacy } from '@/pages/HomeLegacy'
import { HomeV2 } from '@/pages/HomeV2'
import { HomeV2Command } from '@/pages/HomeV2Command'
import { HomeV2IntelPreview } from '@/pages/HomeV2_IntelPreview'
import { BugHunter } from '@/pages/playstore/BugHunter'
import { HealthCheck } from '@/pages/playstore/HealthCheck'
import { BeforeAfterAnalysis } from '@/pages/playstore/BeforeAfterAnalysis'
import { AppComparator } from '@/pages/playstore/AppComparator'
import { TrendSpotter } from '@/pages/youtube/TrendSpotter'
import { PainPointMiner } from '@/pages/youtube/PainPointMiner'
import { ContentDNAMapper } from '@/pages/youtube/ContentDNAMapper'
import { FormatMiner } from '@/pages/youtube/FormatMiner'
import { AudienceSignalMiner } from '@/pages/youtube/AudienceSignalMiner'
import { MarketMapper } from '@/pages/googlemaps/MarketMapper'
import { Settings } from '@/pages/Settings'
import { PlanBilling } from '@/pages/PlanBilling'
import { Schedules } from '@/pages/Schedules'
import { useAuth } from '@/contexts/AuthContext'
import { hasGoogleApiKey } from '@/lib/api'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import type { NavigateEventDetail } from '@/lib/navigation'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

// Context Banner Component
function ContextBanner({ decisionText, onDismiss }: { decisionText: string; onDismiss: () => void }) {
  return (
    <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-blue-900">
          You're answering:
        </span>
        <span className="text-sm text-blue-800">
          {decisionText}
        </span>
      </div>
      <button
        onClick={onDismiss}
        className="text-blue-600 hover:text-blue-800 transition-colors"
        aria-label="Dismiss"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

// Feature flag: Use environment variable or default to 'v2'
// To revert to legacy: Set VITE_HOME_VARIANT=v1 in .env file
// For now, defaulting to 'v2'. Change this value to 'v1' or 'legacy' to revert
const HOME_VARIANT: 'v1' | 'v2' | 'legacy' = 'v2'

// Feature flag for HomeV2 variant: 'v2_cards' (cards/grid), 'v2_palette' (command palette), or 'v2_preview' (chooser + intelligence surface)
// To revert to cards: Set VITE_HOME_V2_VARIANT=v2_cards in .env file
// Default to 'v2_preview' for the new chooser + intelligence surface style
const HOME_V2_VARIANT: 'v2_cards' | 'v2_palette' | 'v2_preview' = 
  (import.meta.env.VITE_HOME_V2_VARIANT as 'v2_cards' | 'v2_palette' | 'v2_preview' | undefined) || 'v2_preview'

interface NavigationContext {
  decisionText?: string
  mode?: string
  prefillData?: Record<string, string>
}

export function AppShell() {
  const { token, apiKeyStatus } = useAuth()
  const [activeMainNav, setActiveMainNav] = useState<string>('Home')
  const [activeNestedNav, setActiveNestedNav] = useState<string | null>(null)
  const [navigationContext, setNavigationContext] = useState<NavigationContext | null>(null)
  const [showApiKeyModal, setShowApiKeyModal] = useState(false)

  // Global navigation event listener (for non-router navigation)
  useEffect(() => {
    const onNavigate = (evt: Event) => {
      const e = evt as CustomEvent<NavigateEventDetail>
      if (!e.detail?.mainNav) return
      setActiveMainNav(e.detail.mainNav)
      setActiveNestedNav(e.detail.nestedNav ?? null)
      if (e.detail.context) {
        setNavigationContext(e.detail.context)
      } else {
        setNavigationContext(null)
      }
    }

    window.addEventListener('blitz:navigate', onNavigate as EventListener)
    return () => window.removeEventListener('blitz:navigate', onNavigate as EventListener)
  }, [])

  // Check if user needs to see API key reminder
  useEffect(() => {
    if (token && apiKeyStatus !== null) {
      const hasKey = hasGoogleApiKey(apiKeyStatus)
      const hasSeenReminder = localStorage.getItem('blitzresearch_api_key_reminder_seen') === 'true'
      
      // Show modal if user is logged in, doesn't have API key, and hasn't seen the reminder
      if (!hasKey && !hasSeenReminder) {
        setShowApiKeyModal(true)
      }
    }
  }, [token, apiKeyStatus])

  const handleCloseApiKeyModal = () => {
    setShowApiKeyModal(false)
    localStorage.setItem('blitzresearch_api_key_reminder_seen', 'true')
  }

  const handleGoToSettings = () => {
    setShowApiKeyModal(false)
    localStorage.setItem('blitzresearch_api_key_reminder_seen', 'true')
    setActiveMainNav('Settings')
    setActiveNestedNav('Plan & Billing')
  }

  const handleMainNavClick = (label: string, disabled?: boolean) => {
    if (disabled) return
    setActiveMainNav(label)
    // Clear nested nav when switching to Home or when switching between different main navs
    if (label === 'Home') {
      setActiveNestedNav(null)
      setNavigationContext(null) // Clear context when going back to home
    } else {
      // When clicking Play Store, YouTube, or Google Maps, clear nested nav if it doesn't belong to that section
      const playStoreNested = ['Bug Hunter', 'Health Check', 'Before–After Analysis', 'App Comparator']
      const youtubeNested = ['Format Miner', 'Audience Signal Miner', 'Trend Spotter', 'Pain Point Miner', 'Content DNA Mapper']
      const googleMapsNested = ['Market Mapper', 'Brand Comparator']
      
      if (label === 'Play Store' && activeNestedNav && !playStoreNested.includes(activeNestedNav)) {
        setActiveNestedNav(null)
        setNavigationContext(null)
      } else if (label === 'YouTube' && activeNestedNav && !youtubeNested.includes(activeNestedNav)) {
        setActiveNestedNav(null)
        setNavigationContext(null)
      } else if (label === 'Google Maps' && activeNestedNav && !googleMapsNested.includes(activeNestedNav)) {
        setActiveNestedNav(null)
        setNavigationContext(null)
      }
    }
  }

  const handleNestedNavClick = (label: string, disabled?: boolean) => {
    if (disabled) return
    setActiveNestedNav(label)
    // Clear context when manually navigating
    setNavigationContext(null)
  }

  const handleNavigate = (mainNav: string, nestedNav?: string, context?: NavigationContext) => {
    setActiveMainNav(mainNav)
    if (nestedNav) {
      setActiveNestedNav(nestedNav)
    } else {
      setActiveNestedNav(null)
    }
    // Store navigation context for destination tool
    if (context) {
      setNavigationContext(context)
    } else {
      setNavigationContext(null)
    }
  }

  // Helper to render Home component based on feature flag
  const renderHome = () => {
    if (HOME_VARIANT === 'v1' || HOME_VARIANT === 'legacy') {
      return <HomeLegacy onNavigate={handleNavigate} />
    }
    // HomeV2 variant selection
    if (HOME_V2_VARIANT === 'v2_preview') {
      return <HomeV2IntelPreview onNavigate={handleNavigate} />
    }
    if (HOME_V2_VARIANT === 'v2_palette') {
      return <HomeV2Command onNavigate={handleNavigate} />
    }
    return <HomeV2 onNavigate={handleNavigate} />
  }

  // Render page based on navigation state
  const renderPage = () => {
    // Play Store pages
    if (activeMainNav === 'Play Store') {
      if (activeNestedNav === 'Bug Hunter') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <BugHunter navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'Health Check') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <HealthCheck navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'Before–After Analysis') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <BeforeAfterAnalysis navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'App Comparator') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <AppComparator navigationContext={navigationContext} />
          </>
        )
      }
      // If Play Store is selected but no tool chosen, show Home
      return renderHome()
    }

    // YouTube pages
    if (activeMainNav === 'YouTube') {
      if (activeNestedNav === 'Format Miner') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <FormatMiner navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'Audience Signal Miner') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <AudienceSignalMiner navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'Trend Spotter') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <TrendSpotter navigationContext={navigationContext} />
          </>
        )
      }
      if (activeNestedNav === 'Pain Point Miner') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <PainPointMiner />
          </>
        )
      }
      if (activeNestedNav === 'Content DNA Mapper') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <ContentDNAMapper />
          </>
        )
      }
      // If YouTube is selected but no tool chosen, show Home
      return renderHome()
    }

    // Google Maps pages
    if (activeMainNav === 'Google Maps') {
      if (activeNestedNav === 'Market Mapper') {
        return (
          <>
            {navigationContext?.decisionText && (
              <ContextBanner
                decisionText={navigationContext.decisionText}
                onDismiss={() => setNavigationContext(null)}
              />
            )}
            <MarketMapper navigationContext={navigationContext} />
          </>
        )
      }
      // If Google Maps is selected but no tool chosen, show Home
      return renderHome()
    }

    // Settings pages
    if (activeMainNav === 'Settings') {
      if (activeNestedNav === 'Plan & Billing') {
        return <PlanBilling />
      }
      if (activeNestedNav === 'API Keys') {
        return <Settings />
      }
      if (activeNestedNav === 'Schedules') {
        return (
          <ErrorBoundary>
            <Schedules />
          </ErrorBoundary>
        )
      }
      // Default to Plan & Billing if no nested nav
      return <PlanBilling />
    }

    // Default to Home page
    return renderHome()
  }

  return (
    <>
      <div className="min-h-screen w-full flex">
        {/* Left Sidebar - Fixed Width */}
        <div className="w-[280px] flex-shrink-0">
          <Sidebar
            activeMainNav={activeMainNav}
            activeNestedNav={activeNestedNav}
            onMainNavClick={handleMainNavClick}
            onNestedNavClick={handleNestedNavClick}
          />
        </div>
        
        {/* Main Content Area */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden bg-white">
          {/* Top Bar */}
          <TopBar />
          
          {/* Scrollable Main Content */}
          <main className="flex-1 overflow-y-auto bg-white w-full">
            <div className="w-full max-w-none px-10 py-8">
              {renderPage()}
            </div>
          </main>
        </div>
      </div>

      {/* API Key Reminder Modal */}
      {showApiKeyModal && (
        <ApiKeyReminderModal
          onClose={handleCloseApiKeyModal}
          onGoToSettings={handleGoToSettings}
        />
      )}
    </>
  )
}

