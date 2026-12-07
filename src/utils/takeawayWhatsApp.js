import { formatPickupTime } from './pickupTime.js'

const pickupPattern = /^T\d{3,}$/

export function takeawayWhatsAppLink(number, pickupCode, language) {
  if (!/^[1-9]\d{7,14}$/.test(number ?? '') || !pickupPattern.test(pickupCode ?? '')) return ''
  const message = language === 'zh'
    ? `你好，我刚下了外带单，取餐号 *${pickupCode}*。请确认预计几点可以来取，谢谢！`
    : `Hi, I placed a take-away order. My pickup number is *${pickupCode}*. Could you confirm the pickup time? Thanks!`
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}

export function takeawayConfirmationText({ pickupCode, pickupEstimatedAt, takeawayMessageLanguage } = {}) {
  if (!pickupPattern.test(pickupCode ?? '')) return ''
  const chinese = takeawayMessageLanguage === 'zh'
  const time = formatPickupTime(pickupEstimatedAt, chinese ? 'zh-CN' : 'en-MY')
  if (!time) return ''
  return chinese
    ? `取餐号 *${pickupCode}*，已接单。\n*预计取餐时间：${time}*\n谢谢！`
    : `Your take-away order *${pickupCode}* is accepted.\n*Estimated pickup: ${time}*\nThank you!`
}
