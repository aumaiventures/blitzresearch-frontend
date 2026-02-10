export interface NavigateEventDetail {
  mainNav: string
  nestedNav?: string | null
  context?: any
}

/**
 * AppShell uses internal navigation state (not React Router).
 * This helper lets any component request navigation without prop drilling.
 */
export function dispatchNavigate(detail: NavigateEventDetail) {
  window.dispatchEvent(new CustomEvent<NavigateEventDetail>('blitz:navigate', { detail }))
}

export function dispatchNavigateToSettingsSchedules() {
  dispatchNavigate({ mainNav: 'Settings', nestedNav: 'Schedules' })
}


