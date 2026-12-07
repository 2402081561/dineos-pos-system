import OrderTypeBadge from '../../components/common/OrderTypeBadge'
import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../../components/common/Button'
import ConfirmationDialog from '../../components/common/ConfirmationDialog'
import SectionHeading from '../../components/common/SectionHeading'
import StatePanel from '../../components/common/StatePanel'
import CustomerOrderDetailsModal from '../../components/customer/CustomerOrderDetailsModal'
import useCart from '../../hooks/useCart'
import useCustomerOrders from '../../hooks/useCustomerOrders'
import useShopSettings from '../../hooks/useShopSettings'
import WaitingGameLink from '../../components/customer/WaitingGameLink'
import useCustomerSession from '../../hooks/useCustomerSession'
import useToast from '../../hooks/useCustomerToast'
import { cancelCustomerOrder, getPublicMenu } from '../../services/customerApi'
import { formatCurrency } from '../../utils/currency'
import { customerOrderLabel as orderNumber, canCancelCustomerOrder as isCancellable } from '../../utils/customerOrder'

function quantityOf(items) { return (Array.isArray(items) ? items : []).reduce((total, item) => total + Math.max(0, Math.floor(Number(item?.quantity) || 0)), 0) }
function isOrderableMenuItem(item) { return item?.id && String(item.name ?? '').trim() && item.isAvailable === true && Number.isFinite(Number(item.price)) && Number(item.price) >= 0 }

function OrderPreview({ items }) {
  const previewItems = (Array.isArray(items) ? items : []).filter((item) => item?.imageUrl).slice(0, 4)
  return <div className="flex items-center gap-1.5 sm:gap-2">{previewItems.length ? previewItems.map((item, index) => <img alt="" className="h-10 w-10 rounded-lg object-cover sm:h-12 sm:w-12 sm:rounded-xl" key={`${item.menuItemId ?? 'item'}-${index}`} onError={(event) => { event.currentTarget.style.display = 'none' }} src={item.imageUrl} />) : <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-50 text-lg sm:h-12 sm:w-12 sm:rounded-xl sm:text-xl">🍽️</span>}</div>
}

function OrderHistory() {
  const { t, formatDate, statusLabel } = useCustomerLanguage()
  const { orders, isLoading, error } = useCustomerOrders()
  const settings = useShopSettings()
  const { session } = useCustomerSession()
  const { addToCart, isCartLocked } = useCart()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [menuItems, setMenuItems] = useState([])
  const [isMenuLoading, setIsMenuLoading] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? null
  const [orderToCancel, setOrderToCancel] = useState(null)
  const [isCancelling, setIsCancelling] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    let active = true
    setIsMenuLoading(true)
    getPublicMenu().then((items) => { if (active) { setMenuItems(items); setMenuError('') } }).catch((loadError) => { if (active) { console.error('[OrderHistory] Failed to load current menu:', loadError); setMenuError('Current menu availability could not be loaded. Re-order is temporarily unavailable.') } }).finally(() => { if (active) setIsMenuLoading(false) })
    return () => { active = false }
  }, [])

  const currentMenuById = useMemo(() => new Map(menuItems.map((item) => [item.id, item])), [menuItems])

  function handleReorder(order) {
    const skippedItems = []
    let addedQuantity = 0
    ;(Array.isArray(order.items) ? order.items : []).forEach((previousItem) => {
      const currentItem = currentMenuById.get(previousItem?.menuItemId)
      const quantity = Math.floor(Number(previousItem?.quantity))
      if (!isOrderableMenuItem(currentItem) || !Number.isFinite(quantity) || quantity < 1) { skippedItems.push(previousItem?.name || 'an item'); return }
      if (!addToCart(currentItem, quantity, String(previousItem?.notes ?? ''), previousItem.selections ?? [], previousItem.orderType ?? (order.orderType === 'take_away' ? 'take_away' : 'dine_in'))) { skippedItems.push(previousItem?.name || 'an item'); return }
      addedQuantity += quantity
    })
    if (addedQuantity === 0) { const message = 'None of the items from this order are currently available.'; setActionError(message); showToast(message, 'error'); return }
    const message = skippedItems.length ? t('{{count}} items added. {{skipped}} unavailable items were skipped.', { count: addedQuantity, skipped: skippedItems.length }) : t('{{count}} items added to your cart.', { count: addedQuantity })
    setActionError(''); showToast(message); navigate('/cart')
  }

  async function handleCancelOrder() {
    if (!orderToCancel || !session?.sessionId || isCancelling) return
    try { setIsCancelling(true); setActionError(''); await cancelCustomerOrder(session.sessionId, orderToCancel.id); showToast('Your order has been cancelled.'); setOrderToCancel(null) }
    catch (apiError) { console.error('[OrderHistory] Failed to cancel order:', apiError); const message = apiError instanceof Error ? apiError.message : 'We could not cancel this order. Please try again.'; setActionError(message); showToast(message, 'error'); setOrderToCancel(null) }
    finally { setIsCancelling(false) }
  }

  if (isLoading) return <div className="mx-auto max-w-4xl"><StatePanel description={t("Your orders and counter orders for this visit are loading.")} title={t("Loading your orders...")} /></div>
  if (error) return <div className="mx-auto max-w-4xl"><StatePanel description={t(error)} title={t("Order history unavailable")} tone="error" /></div>

  return <div className="mx-auto max-w-4xl space-y-6"><SectionHeading eyebrow={session ? t('Table {{number}}', { number: session.tableNumber }) : t('Customer session')} title={t("My orders")} /><WaitingGameLink enabled={!settings.isLoading && !settings.error && settings.config?.miniGameEnabled === true} orders={orders} />{actionError && <p aria-live="polite" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-medium text-red-700">{t(actionError)}</p>}{menuError && <p aria-live="polite" className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm font-medium text-amber-800">{t(menuError)}</p>}{orders.length === 0 ? <StatePanel description={t("Orders placed by you or at the counter for this visit will appear here.")} title={t("No orders yet")} /> : <section aria-label={t("Order history")} className="space-y-2.5 sm:space-y-3">{orders.map((order) => { const itemCount = quantityOf(order.items); const status = String(order.status ?? 'unknown').toLowerCase(); const paymentStatus = String(order.paymentStatus ?? 'pending').toLowerCase(); return <article className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-5" key={order.id}><div className="mb-2.5 flex items-center gap-2.5 sm:mb-3 sm:gap-3"><OrderPreview items={order.items} /><span className="text-xs text-slate-500">{t('{{count}} items', { count: itemCount })}</span></div><div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3"><div><p className="text-sm font-bold text-slate-900 sm:text-base">{t(orderNumber(order))}</p><div className="mt-1 flex flex-wrap gap-1.5"><OrderTypeBadge orderType={order.orderType} />{order.isCounterOrder && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{t("Ordered at counter")}</span>}</div><p className="mt-1 text-xs text-slate-500 sm:text-sm">{formatDate(order.createdAt)} · {t('Table {{number}}', { number: order.tableNumber ?? order.tableId ?? '—' })}</p></div><div className="text-right"><p className="text-base font-extrabold text-orange-600 sm:text-lg">{formatCurrency(order.grandTotal)}</p><p className="mt-1 text-[11px] font-semibold capitalize text-slate-500 sm:text-xs">{statusLabel(status)} · {order.items?.some((item) => item.paidQuantity > 0) && paymentStatus !== 'paid' ? t('Partially paid') : statusLabel(paymentStatus)}</p></div></div><div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 sm:mt-3 sm:gap-3 sm:pt-3"><p className="text-xs text-slate-600 sm:text-sm">{t('{{count}} items', { count: itemCount })}</p><div className="flex flex-wrap justify-end gap-1.5 sm:gap-2"><Button className="px-2.5 py-1.5 text-[11px] sm:px-3 sm:py-2 sm:text-xs" onClick={() => setSelectedOrderId(order.id)} variant="outline">{t("View details")}</Button><Button className="px-2.5 py-1.5 text-[11px] sm:px-3 sm:py-2 sm:text-xs" disabled={isMenuLoading || Boolean(menuError) || isCartLocked} onClick={() => handleReorder(order)} variant="secondary">{isMenuLoading ? t("Checking menu...") : t("Re-order")}</Button>{isCancellable(order) && <Button className="px-2.5 py-1.5 text-[11px] sm:px-3 sm:py-2 sm:text-xs" onClick={() => setOrderToCancel(order)} variant="danger">{t("Cancel order")}</Button>}</div></div></article> })}</section>}{selectedOrder && <CustomerOrderDetailsModal onClose={() => setSelectedOrderId(null)} order={selectedOrder} />}{orderToCancel && <ConfirmationDialog confirmLabel={t("Cancel order")} description={t("This is only possible while the order has not reached the kitchen. This action cannot be undone.")} isLoading={isCancelling} onCancel={() => setOrderToCancel(null)} onConfirm={handleCancelOrder} title={t("Cancel this order?")} />}</div>
}

export default OrderHistory
