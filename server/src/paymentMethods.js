// Keep the existing TNG storage value so new and historical TNG sales stay in one bucket.
export const newPaymentMethods = Object.freeze(['Cash', 'SPay', "Touch 'n Go"])

export function checkoutPaymentLabel(method) {
  return method === "Touch 'n Go" ? 'TNG' : method
}

const reportKeys = new Map([
  ['Cash', 'cash'], ['SPay', 'spay'], ["Touch 'n Go", 'touchNGo'],
  ['Credit/Debit Card', 'card'], ['GrabPay', 'grabPay'], ['FPX', 'fpx'],
])

export function paymentReportKey(method) {
  return reportKeys.get(method) ?? 'other'
}

export function emptyPaymentBreakdown() {
  return { cash: 0, spay: 0, touchNGo: 0, card: 0, grabPay: 0, fpx: 0, other: 0 }
}
