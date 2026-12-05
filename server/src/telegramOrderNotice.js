const singleLine = value => String(value ?? '').replace(/\s+/g, ' ').trim()
const escapeHtml = value => singleLine(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function createTelegramOrderNotice({ env = process.env, fetchImpl = globalThis.fetch, warn = console.warn } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim()
  const chatId = env.TELEGRAM_ORDER_CHAT_ID?.trim()
  const enabled = env.TELEGRAM_ORDER_NOTICES_ENABLED === 'true'
  const configured = /^\d+:[\w-]+$/.test(token ?? '') && /^-?[1-9]\d*$/.test(chatId ?? '')
  if (enabled && !configured) warn('Telegram order notices enabled but configuration is incomplete.')

  return async function notify(order, { tableNumber, isTakeawayQr } = {}, items = []) {
    if (!enabled || !configured) return
    const location = !isTakeawayQr && tableNumber != null ? `Table ${tableNumber}` : 'Takeaway'
    const total = Number(order.grandTotal)
    const orderLabel = order.tableOrderNumber != null ? ` · #${escapeHtml(order.tableOrderNumber)}` : ''
    const header = `🔔 <b>新订单 · NEW ORDER</b>\n<b>${escapeHtml(location)}${orderLabel}</b>`
    const footer = Number.isFinite(total) ? `\n\n<b>TOTAL · RM ${total.toFixed(2)}</b>` : ''
    let text = header
    for (const [index, item] of items.entries()) {
      const options = (item.optionSnapshot ?? []).flatMap(group => group.options.map(option => singleLine(option.label))).filter(Boolean)
      const notes = singleLine(item.notes)
      const line = [
        `\n\n<b>${escapeHtml(item.quantity)}× ${escapeHtml(item.name)}</b>`,
        options.length ? `    ↳ Options: ${escapeHtml(options.join(', '))}` : null,
        notes ? `    ↳ <b>Note:</b> ${escapeHtml(notes)}` : null,
      ].filter(Boolean).join('\n')
      if (text.length + line.length + footer.length > 3800) {
        text += `\n… ${items.length - index} more line(s) in DineOS`
        break
      }
      text += line
    }
    text += footer
    try {
      const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, disable_notification: false, allow_paid_broadcast: false }),
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok || !(await response.json()).ok) warn('Telegram order notice was not accepted.')
    } catch {
      // Error details can contain the credential-bearing request URL.
      warn('Telegram order notice could not be sent.')
    }
  }
}
