import { Link } from 'react-router-dom'
import useCustomerLanguage from '../../hooks/useCustomerLanguage'

export default function WaitingGameLink({ enabled, orders }) {
  const { t } = useCustomerLanguage()
  const waiting = enabled && orders.find(order => order.id && ['received', 'preparing'].includes(String(order.status).toLowerCase()))
  if (!waiting) return null
  return <Link to="/more/catch" state={{ waitingOrderId: waiting.id }} className="flex items-center gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-3 text-orange-950 hover:border-orange-400 focus-visible:ring-2 focus-visible:ring-orange-500">
    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-xl">🎮</span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">{t('Play while you wait')}</span><span className="block text-xs text-orange-900">{t('Catch the ingredients')} · {t('30 seconds')}</span></span>
    <span className="shrink-0 rounded-lg bg-orange-600 px-2.5 py-2 text-xs font-bold text-white">{t('Play game')} <span aria-hidden="true">→</span></span>
  </Link>
}
