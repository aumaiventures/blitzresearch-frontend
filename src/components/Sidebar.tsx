import React, { useState } from 'react'
import { Home, Tablet, Play, MapPin, LogOut, Eye, Zap, Bug, GitCompare, TrendingUp, MessageSquare, Dna, ChevronDown, Map, Settings, Key, CreditCard, ArrowUpRight, Calendar } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { getTierDisplayName } from '@/lib/tiers'
import { LockBadge } from '@/components/LockedFeature'

interface NavItem {
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string
  badgeColor?: string
  disabled?: boolean
}

interface NestedNavItem {
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string
  disabled?: boolean
}

const mainNavItems: NavItem[] = [
  { label: 'Home', icon: Home },
  { label: 'Play Store', icon: Tablet, badge: 'Reviews' },
  { label: 'YouTube', icon: Play, badge: 'Videos' },
  { label: 'Google Maps', icon: MapPin, badge: 'Places' },
]

const playStoreTools: NestedNavItem[] = [
  { label: 'Bug Hunter', icon: Bug },
  { label: 'Health Check', icon: Bug },
  { label: 'Before–After Analysis', icon: Bug, badge: 'Pro+' },
  { label: 'App Comparator', icon: GitCompare },
]

const youtubeTools: NestedNavItem[] = [
  { label: 'Trend Spotter', icon: TrendingUp },
  { label: 'Pain Point Miner', icon: MessageSquare },
  { label: 'Content DNA Mapper', icon: Dna },
]

const googleMapsTools: NestedNavItem[] = [
  { label: 'Market Mapper', icon: Map },
]

const settingsTools: NestedNavItem[] = [
  { label: 'Plan & Billing', icon: CreditCard },
  { label: 'API Keys', icon: Key },
  { label: 'Schedules', icon: Calendar },
]

interface SidebarProps {
  activeMainNav: string
  activeNestedNav: string | null
  onMainNavClick: (label: string, disabled?: boolean) => void
  onNestedNavClick: (label: string, disabled?: boolean) => void
}

export function Sidebar({ activeMainNav, activeNestedNav, onMainNavClick, onNestedNavClick }: SidebarProps) {
  const { credits, logout, userPlan } = useAuth()
  // Don't show credits for FREE tier users
  const showCredits = userPlan && userPlan.tier !== 'FREE'
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(['Play Store', 'YouTube', 'Google Maps']))

  const handleMainNavClick = (label: string, disabled?: boolean) => {
    if (disabled) return
    onMainNavClick(label, disabled)
    
    // Toggle expand/collapse for sections with sub-items
    if (label === 'Play Store' || label === 'YouTube' || label === 'Google Maps') {
      setExpandedSections(prev => {
        const newSet = new Set(prev)
        if (newSet.has(label)) {
          newSet.delete(label)
        } else {
          newSet.add(label)
        }
        return newSet
      })
    }
  }

  const handleNestedNavClick = (label: string, disabled?: boolean, parentLabel?: string) => {
    if (disabled) return
    // Ensure parent is set when clicking nested item
    if (parentLabel) {
      onMainNavClick(parentLabel, false)
    }
    onNestedNavClick(label, disabled)
  }

  const isExpanded = (section: string) => expandedSections.has(section)

  const handleSignOut = () => {
    logout()
    window.location.reload()
  }

  return (
    <aside className="w-[280px] bg-[#0f1117] border-r border-border flex flex-col h-full">
      {/* Logo Section */}
      <div className="p-6 border-b border-border">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500/20 to-blue-600/20 flex items-center justify-center border border-blue-500/30 shadow-[0_0_20px_rgba(59,130,246,0.3)]">
            <Zap className="w-5 h-5 text-blue-400" fill="currentColor" style={{ filter: 'drop-shadow(0 0 4px rgba(96, 165, 250, 0.6))' }} />
          </div>
          <div>
            <h1 className="text-white font-semibold text-lg leading-tight">BlitzResearch</h1>
            <p className="text-gray-400 text-xs">Research Intelligence</p>
          </div>
        </div>
      </div>

      {/* Credits Pill - Only show for STARTER/PRO users */}
      {showCredits && (
        <div className="px-6 pt-6 pb-4">
          <button className="w-full px-4 py-2.5 rounded-full bg-gradient-to-r from-green-500/20 to-emerald-500/20 border border-green-500/30 flex items-center justify-between group hover:from-green-500/30 hover:to-emerald-500/30 transition-all shadow-[0_0_15px_rgba(34,197,94,0.3)]">
            <span className="text-green-400 font-medium text-sm">{credits} Credits available</span>
            <Eye className="w-4 h-4 text-green-400/70 group-hover:text-green-400 transition-colors" />
          </button>
        </div>
      )}

      {/* Sign Out - Moved up */}
      <div className="px-4 pb-4">
        <button 
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-[#1a1d29] hover:text-white transition-colors group"
        >
          <LogOut className="w-5 h-5 text-gray-300 group-hover:text-white transition-colors" />
          <span className="font-medium">Sign Out</span>
        </button>
      </div>

      {/* Main Navigation */}
      <div className="flex-1 px-4 py-4 overflow-y-auto">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-3 mb-3">
          MAIN NAVIGATION
        </h2>
        <nav className="space-y-1 mb-6">
          {mainNavItems.map((item) => {
            const Icon = item.icon
            const isActive = activeMainNav === item.label
            const isDisabled = item.disabled
            const hasSubItems = (item.label === 'Play Store' && playStoreTools.length > 0) || 
                               (item.label === 'YouTube' && youtubeTools.length > 0) ||
                               (item.label === 'Google Maps' && googleMapsTools.length > 0)
            const isExpandedSection = hasSubItems && isExpanded(item.label)
            const subItems = item.label === 'Play Store' ? playStoreTools : 
                            item.label === 'YouTube' ? youtubeTools :
                            item.label === 'Google Maps' ? googleMapsTools : []

            return (
              <React.Fragment key={item.label}>
                <button
                  onClick={() => handleMainNavClick(item.label, item.disabled)}
                  disabled={isDisabled}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-semibold transition-colors group relative",
                    isDisabled && "opacity-50 cursor-not-allowed",
                    isActive
                      ? "bg-[#1a1d29] text-blue-400"
                      : !isDisabled && "text-gray-300 hover:bg-[#1a1d29] hover:text-white"
                  )}
                >
                  <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <Icon className={cn(
                      "w-5 h-5",
                      isActive ? "text-blue-400" : isDisabled ? "text-gray-400" : "text-gray-300 group-hover:text-white"
                    )} />
                  </div>
                  <span className="flex-1 text-left">{item.label}</span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {item.badge && (
                      <span className={cn(
                        "text-xs px-2 py-0.5 rounded-full font-medium ml-auto",
                        item.badgeColor === 'purple'
                          ? "bg-purple-500/20 text-white border border-purple-500/30"
                          : "bg-[#1a1d29] text-gray-300"
                      )}>
                        {item.badge}
                      </span>
                    )}
                    {hasSubItems && (
                      <ChevronDown className={cn(
                        "w-4 h-4 transition-transform duration-200 flex-shrink-0",
                        isExpandedSection ? "rotate-0" : "-rotate-90",
                        isActive ? "text-blue-400" : "text-gray-400"
                      )} />
                    )}
                  </div>
                </button>

                {/* Nested sub-items with visual guide line */}
                {hasSubItems && isExpandedSection && (
                  <div className="relative ml-3 space-y-1 mb-2">
                    {/* Single continuous vertical guide line from parent to last child */}
                    <div className="absolute left-0 top-0 bottom-0 w-px bg-border/30" />
                    
                    {subItems.map((subItem) => {
                      const SubIcon = subItem.icon
                      const isSubActive = activeNestedNav === subItem.label
                      const isSubDisabled = subItem.disabled
                      return (
                          <button
                            key={subItem.label}
                            onClick={() => handleNestedNavClick(subItem.label, subItem.disabled, item.label)}
                            disabled={isSubDisabled}
                          className={cn(
                            "w-full flex items-center gap-3 pl-8 pr-3 py-2 rounded-lg text-sm transition-colors group relative",
                            isSubDisabled && "opacity-50 cursor-not-allowed",
                            isSubActive
                              ? "bg-[#1a1d29] text-blue-400"
                              : !isSubDisabled && "text-gray-400 hover:bg-[#1a1d29] hover:text-white"
                          )}
                        >
                          <div className="w-4 h-4 flex items-center justify-center flex-shrink-0 opacity-60">
                            <SubIcon className={cn(
                              "w-3.5 h-3.5",
                              isSubActive ? "text-blue-400 opacity-100" : isSubDisabled ? "text-gray-500" : "text-gray-400 group-hover:text-white group-hover:opacity-80"
                            )} />
                          </div>
                          <span className="flex-1 text-left font-normal">{subItem.label}</span>
                          {subItem.badge && (
                            <span className={cn(
                              "text-xs px-2 py-0.5 rounded-full font-medium ml-auto flex-shrink-0",
                              subItem.badge === 'Soon'
                                ? "bg-purple-500/20 text-white border border-purple-500/30"
                                : "bg-[#1a1d29] text-gray-300"
                            )}>
                              {subItem.badge}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </React.Fragment>
            )
          })}
        </nav>

        {/* Settings Section */}
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-3 mb-3 mt-6">
          SETTINGS
        </h2>
        <nav className="space-y-1">
          <button
            onClick={() => handleMainNavClick('Settings', false)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-semibold transition-colors group relative",
              activeMainNav === 'Settings'
                ? "bg-[#1a1d29] text-blue-400"
                : "text-gray-300 hover:bg-[#1a1d29] hover:text-white"
            )}
          >
            <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
              <Settings className={cn(
                "w-5 h-5",
                activeMainNav === 'Settings' ? "text-blue-400" : "text-gray-300 group-hover:text-white"
              )} />
      </div>
            <span className="flex-1 text-left">Settings</span>
          </button>

          {/* Settings sub-items */}
          {activeMainNav === 'Settings' && (
            <div className="relative ml-3 space-y-1 mb-2">
              <div className="absolute left-0 top-0 bottom-0 w-px bg-border/30" />
              {settingsTools.map((item) => {
                const Icon = item.icon
                const isSubActive = activeNestedNav === item.label
                return (
        <button 
                    key={item.label}
                    onClick={() => handleNestedNavClick(item.label, item.disabled, 'Settings')}
                    className={cn(
                      "w-full flex items-center gap-3 pl-8 pr-3 py-2 rounded-lg text-sm transition-colors group relative",
                      isSubActive
                        ? "bg-[#1a1d29] text-blue-400"
                        : "text-gray-400 hover:bg-[#1a1d29] hover:text-white"
                    )}
                  >
                    <div className="w-4 h-4 flex items-center justify-center flex-shrink-0 opacity-60">
                      <Icon className={cn(
                        "w-3.5 h-3.5",
                        isSubActive ? "text-blue-400 opacity-100" : "text-gray-400 group-hover:text-white group-hover:opacity-80"
                      )} />
                    </div>
                    <span className="flex-1 text-left font-normal">{item.label}</span>
        </button>
                )
              })}
            </div>
          )}
        </nav>
      </div>
    </aside>
  )
}

