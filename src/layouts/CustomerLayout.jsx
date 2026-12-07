import useCustomerLanguage from '../hooks/useCustomerLanguage'
import LanguageSwitch from '../components/customer/LanguageSwitch'
import CustomerCartShortcut from '../components/customer/CustomerCartShortcut'
import CustomerMobileNavigation from '../components/customer/CustomerMobileNavigation'
import PortalLayout from '../components/common/PortalLayout'
import useCart from '../hooks/useCart'
import useShopSettings from '../hooks/useShopSettings'
import useCustomerSession from '../hooks/useCustomerSession'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useLayoutEffect } from 'react'

function CustomerLayoutContent() {
  const { t } = useCustomerLanguage()
  const { cartItems = [], cartItemCount, isCartLocked } = useCart()
  const cartSubtotal = cartItems.reduce((total, item) => total + Number(item.unitPrice) * Number(item.quantity), 0)
  const { session } = useCustomerSession()
  const { pathname, search } = useLocation()
  const tableReference = new URLSearchParams(search).get('table')?.trim() ?? ''
  const tableQuery = /^[1-9]\d*$/.test(tableReference) ? `?table=${encodeURIComponent(tableReference)}` : ''
  useLayoutEffect(() => {
    // Menu category/dish selection may leave the viewport far down the page.
    // Review and confirmation must start at their heading, not at that offset.
    // Only the menu owns a saved browse position; other customer pages start
    // at their heading. Do not race useMenuBrowse's layout-effect restoration.
    if (pathname !== '/menu') window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])
  const { settings, isLoading: settingsLoading, error: settingsError } = useShopSettings()
  const isOrdersPage = ['/orders', '/tracking'].includes(pathname)
  const isTableBillPage = ['/table-summary', '/bill'].includes(pathname)
  const navigation = session ? [
    { active: pathname.startsWith('/menu') || pathname === '/cart', label: 'Menu', to: '/menu' },
    { active: isOrdersPage, label: 'My Orders', to: '/orders' },
    ...(session.isTakeawayQr ? [{active:pathname==='/takeaway',label:'My pickup',to:'/takeaway'}] : [
      { active: isTableBillPage, label: 'Table Bill', to: '/table-summary' },
      { active: pathname.startsWith('/more/') || ['/more', '/service-requests', '/member', '/rewards'].includes(pathname), label: 'More', to: '/more' },
    ]),
  ] : [
    { end: true, label: 'Home', to: `/${tableQuery}` },
    { label: 'Welcome', to: `/join${tableQuery}` },
  ]
  const sectionLinks = isOrdersPage ? [
    { label: 'My orders', to: '/orders' },
    { label: 'Track latest order', to: '/tracking' },
  ] : []
  const sectionNavigation = session && sectionLinks.length > 0 && <nav aria-label={isOrdersPage ? t("Order views") : t("Table bill views")} className="mx-auto flex max-w-4xl gap-2 rounded-xl border border-slate-100 bg-white p-1.5">{sectionLinks.map(({ label, to }) => <NavLink className={({ isActive }) => `flex-1 rounded-lg px-3 py-2 text-center text-xs font-semibold transition sm:text-sm ${isActive ? 'bg-orange-50 text-orange-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'}`} end key={to} to={to}>{t(label)}</NavLink>)}</nav>

  const isGamePage = pathname.replace(/\/+$/, '') === '/more/catch'
  const showGameCart = session && isGamePage && cartItemCount > 0
  const showCartShortcut = session && pathname !== '/cart' && !isGamePage
  const orderingNotice = session && !settingsLoading && (settingsError || !settings.isAcceptingOrders)
  // PortalLayout renders floatingAction outside the animated main element, so
  // its fixed position stays attached to the viewport while scrolling.
  const cartShortcut = showCartShortcut && <CustomerCartShortcut aboveOrderBar={pathname.startsWith('/menu/')} itemCount={cartItemCount} subtotal={cartSubtotal} />
  const unconfirmedNotice = session && isCartLocked && <div role="status" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p className="font-bold">{t('Order confirmation pending')}</p><p>{t('Your previous order is not confirmed yet. Retry it before changing your cart.')}</p>{pathname !== '/cart' && <Link className="inline-block min-h-11 rounded-lg bg-white px-3 py-2.5 font-bold underline" to="/cart">{t('Retry previous order')}</Link>}</div>
  const contentHeader = (orderingNotice || sectionNavigation || unconfirmedNotice || showGameCart) ? <div className="space-y-2">{orderingNotice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">{t(settingsError || settings.orderingMessage || 'QR ordering is paused. Please ask our staff to order.')}</p>}{unconfirmedNotice}{sectionNavigation}{showGameCart && <div className="mx-auto flex max-w-lg justify-end"><CustomerCartShortcut inline itemCount={cartItemCount} /></div>}</div> : null

  return <div className={`customer-ui ${session ? 'customer-ui--joined' : ''} ${showCartShortcut ? 'customer-ui--with-cart pb-24' : ''}`}><PortalLayout connectionWarningsOnly area={t('Customer')} badgeLabel={session?.isTakeawayQr?t('Take-away ordering'):session ? t('Table {{number}}', { number: session.tableNumber }) : t('Customer')} headerAction={<LanguageSwitch />} fixedMobileNavigation={Boolean(session)} mobileNavigation={session ? <CustomerMobileNavigation navigation={navigation}/> : undefined} compactMobileNavigation={Boolean(session)} contentHeader={contentHeader} floatingAction={cartShortcut} mobileNavigationTop={!session} navigationLabel={t('Customer navigation')} navigation={navigation.map((link) => ({ ...link, label: t(link.label) }))} showAccountControls={false} /></div>
}

function CustomerLayout() {
  return <CustomerLayoutContent />
}

export default CustomerLayout
