import { useEffect, useMemo, useState } from 'react'
import { subscribeToSupabaseSettlement } from '../services/adminApiService'
import { emptyPaymentBreakdown, paymentReportKey } from '../../server/src/paymentMethods'

function useShiftClosing() {
  const [orders, setOrders] = useState([])
  const [todayOrders, setTodayOrders] = useState([])
  const [closings, setClosings] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [refundSummary, setRefundSummary] = useState({ refundsAvailable: false, refundTotal: null })

  useEffect(() => {
    const onError = (apiError) => {
      console.error('[Shift Closing] API query failed:', apiError)
      setError('We could not load settlement data. Please try again shortly.')
      setIsLoading(false)
    }
    return subscribeToSupabaseSettlement((data) => {
      setOrders(data.paidPayments.map((payment) => ({ ...payment, grandTotal: payment.amount })))
      setRefundSummary(data.refundSummary ?? { refundsAvailable: false, refundTotal: null })
      setTodayOrders(data.todayOrders)
      setClosings(data.closings.map((closing) => ({ ...closing, ...(closing.summary ?? {}) })))
      setError('')
      setIsLoading(false)
    }, onError)
  }, [])

  const summary = useMemo(() => {
    const breakdown = emptyPaymentBreakdown()
    const counts = emptyPaymentBreakdown()
    orders.forEach((order) => {
      const key = paymentReportKey(order.paymentMethod)
      breakdown[key] += Number(order.grandTotal) || 0
      counts[key] += 1
    })
    const grandTotal = Object.values(breakdown).reduce((sum, amount) => sum + amount, 0)
    const transactionCount = orders.length
    const bills = orders.map((order) => Number(order.grandTotal) || 0)
    return {
      ...breakdown,
      counts,
      grandTotal,
      ...refundSummary,
      netReceipts: refundSummary.refundsAvailable ? Math.round((grandTotal - refundSummary.refundTotal) * 100) / 100 : null,
      transactionCount,
      totalPaidOrders: transactionCount,
      pendingPayments: todayOrders.filter((order) => String(order.status).toLowerCase() === 'served' && String(order.paymentStatus ?? 'pending').toLowerCase() !== 'paid').length,
      cancelledOrders: todayOrders.filter((order) => ['cancelled', 'canceled'].includes(String(order.status).toLowerCase())).length,
      averageBill: transactionCount ? grandTotal / transactionCount : 0,
      highestBill: bills.length ? Math.max(...bills) : 0,
      lowestBill: bills.length ? Math.min(...bills) : 0,
    }
  }, [orders, todayOrders, refundSummary])

  return { closings, error, isLoading, orders, summary }
}

export default useShiftClosing
