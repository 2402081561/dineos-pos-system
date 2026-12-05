import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { useId, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import useAdminAuth from '../../hooks/useAdminAuth'
import useShopSettings from '../../hooks/useShopSettings'
import PortalNavigation from './PortalNavigation'
import LanguageSwitch from '../customer/LanguageSwitch'
import ConnectionStatus from './ConnectionStatus'
import BrandMark from './BrandMark'
import StaffNotificationManifest from './StaffNotificationManifest'
import PortalPageContent from './PortalPageContent'
import usePortalTheme from '../../hooks/usePortalTheme'
import PortalThemeToggle from './PortalThemeToggle'

function PortalLayout({ area, badgeLabel = area, showAccountControls = true, fixedMobileNavigation = false, mobileNavigationTop = false, compactMobileNavigation = false, mobileNavigation, collapsibleNavigation = false, collapsibleDesktopSidebar = false, wideWorkspace = false, containedWorkspace = false, subdued = false, floatingAction, headerAction, contentHeader, connectionWarningsOnly = false, navigationLabel = `${area} navigation`, navigation }) {
  const { t: uiText } = useCustomerLanguage()
  const employeePortal = ['Admin', 'Cashier', 'Kitchen', 'Staff'].includes(area)
  const { theme, toggleTheme } = usePortalTheme(employeePortal)
  const themeControl = employeePortal ? <PortalThemeToggle theme={theme} onToggle={toggleTheme} /> : null
  const [sidebarHidden, setSidebarHidden] = useState(false)
  const navId = useId()
  const desktopSidebarHidden = collapsibleDesktopSidebar && sidebarHidden
  const sidebarAction = uiText(desktopSidebarHidden ? 'Show sidebar' : 'Hide sidebar')

  const location = useLocation()
  const { authError, authUser } = useAdminAuth()
  const { name } = useShopSettings()
  return (
    <div data-employee-portal={employeePortal || undefined} data-contained-workspace={containedWorkspace || undefined} className={`min-h-screen ${containedWorkspace ? 'lg:flex lg:h-dvh lg:min-h-0 lg:flex-col lg:overflow-hidden' : ''} ${subdued ? 'bg-slate-50' : 'bg-[#fffaf7]'}`}>
      {['admin', 'cashier'].includes(authUser?.role) && <StaffNotificationManifest />}
      <header data-portal-header className="sticky top-0 z-20 shrink-0 border-b border-slate-200/70 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-4 sm:px-6 lg:h-[72px] lg:px-4 lg:py-0">
          <div className="flex min-w-0 flex-1 items-center gap-1 pr-2 lg:gap-3">
            {collapsibleDesktopSidebar && <button aria-controls={navId} aria-expanded={!desktopSidebarHidden} aria-label={sidebarAction} title={sidebarAction} type="button" onClick={() => setSidebarHidden(hidden => !hidden)} className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 lg:inline-flex">
              <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16" />
                <path d={desktopSidebarHidden ? 'm13 9 3 3-3 3' : 'm16 9-3 3 3 3'} />
              </svg>
            </button>}
            <NavLink className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900 sm:text-xl" title={name} to="/">
              <BrandMark decorative /><span className="truncate">{name}</span>
            </NavLink>
            {employeePortal && <ConnectionStatus compact />}
          </div>
          <div className="flex items-center gap-2">{showAccountControls && <span className="hidden max-w-44 truncate text-sm text-slate-500 sm:inline" title={authUser?.displayName || authUser?.email}>{authUser?.displayName || authUser?.email}</span>}<span className={`rounded-full bg-orange-50 px-3 py-1 text-sm font-medium text-orange-700 ${themeControl ? 'hidden sm:inline' : ''}`}>{uiText(badgeLabel)}</span>{themeControl}{headerAction || <LanguageSwitch />}</div>
        </div>
      </header>
      {authError && <div aria-live="polite" className={`shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-800 ${desktopSidebarHidden ? '' : 'lg:ml-56'} ${containedWorkspace ? 'lg:max-h-28 lg:overflow-y-auto' : ''}`}>{uiText(authError)}</div>}
      <div className={`flex flex-col gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:flex-row lg:pr-6 ${desktopSidebarHidden ? 'lg:pl-6' : 'lg:pl-60'} ${containedWorkspace ? 'lg:min-h-0 lg:flex-1 lg:overflow-hidden' : ''} ${fixedMobileNavigation ? 'pb-24 lg:pb-6' : ''}`}>
        <nav id={navId} data-portal-navigation aria-label={navigationLabel} data-mobile-navigation={fixedMobileNavigation ? 'bottom' : undefined} className={`${desktopSidebarHidden ? 'lg:hidden' : ''} ${mobileNavigationTop ? '' : 'w-full'} ${fixedMobileNavigation ? 'fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/80 bg-white/95 px-3 py-2 shadow-[0_-8px_20px_rgb(15,23,42,0.08)] backdrop-blur lg:inset-x-auto' : ''} ${mobileNavigationTop ? 'sticky top-[73px] z-10 -mx-4 w-[calc(100%+2rem)] border-b border-slate-200/80 bg-white/95 px-3 py-2 shadow-sm backdrop-blur sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6' : ''} lg:fixed lg:inset-y-0 lg:left-0 lg:top-[73px] lg:z-10 lg:m-0 lg:w-56 lg:overflow-y-auto lg:overscroll-contain lg:border-b-0 lg:border-t-0 lg:border-r lg:border-slate-200/70 lg:bg-white lg:px-3 lg:py-5 lg:shadow-none lg:backdrop-blur-none`}>
          {mobileNavigation ? <><div className="lg:hidden">{mobileNavigation}</div><div className="hidden lg:block"><PortalNavigation navigation={navigation} compact={compactMobileNavigation} collapsible={collapsibleNavigation}/></div></> : <PortalNavigation navigation={navigation} compact={compactMobileNavigation} collapsible={collapsibleNavigation} />}
        </nav>
        <main className={`page-transition mx-auto w-full min-w-0 flex-1 ${containedWorkspace ? 'lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden' : ''} ${wideWorkspace ? 'max-w-[1920px]' : 'max-w-7xl'}`} key={location.pathname}>
          {contentHeader && <div className="mb-5">{contentHeader}</div>}
          <ConnectionStatus warningsOnly={employeePortal || connectionWarningsOnly} />
          <PortalPageContent><Outlet /></PortalPageContent>
        </main>
      </div>
      {floatingAction}
    </div>
  )
}

export default PortalLayout
