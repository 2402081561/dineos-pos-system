import { loadStoreSettings } from './shopSettings.js'

// Run after the order/payment/handoff transaction has committed. A failed
// cleanup must never turn an already committed payment into a failed response.
export async function tryAutoClearPaidVisit(client, visitId, warn = console.warn) {
  if (!visitId) return false
  try {
    await client.query('BEGIN')
    await client.query("SET LOCAL lock_timeout = '750ms'")
    const { config } = await loadStoreSettings(client)
    let cleared = false
    if (config.autoClearPaidTables === true) {
      const table = await client.query(`SELECT id FROM restaurant_tables WHERE id = (
        SELECT table_id FROM table_sessions WHERE id = $1 AND status = 'active'
      ) FOR UPDATE`, [visitId])
      if (table.rowCount) {
        const visit = await client.query("SELECT id FROM table_sessions WHERE id = $1 AND table_id = $2 AND status = 'active' FOR UPDATE", [visitId, table.rows[0].id])
        if (visit.rowCount) {
          const { rows: [check] } = await client.query(`SELECT
            count(*) FILTER (WHERE payment_status = 'paid') > 0 AS paid,
            count(*) FILTER (WHERE payment_status IS DISTINCT FROM 'paid'
              OR NOT (status = 'served' OR (status = 'ready' AND NOT $2::boolean))
              OR EXISTS (SELECT 1 FROM order_items WHERE order_id = orders.id AND paid_quantity < quantity)) = 0 AS finished
            FROM orders WHERE table_session_id = $1 AND status <> 'cancelled'`, [visitId, config.requireHandoffConfirmation])
          if (check?.paid && check.finished) {
            await client.query('UPDATE customer_sessions SET left_at = COALESCE(left_at, now()) WHERE table_session_id = $1', [visitId])
            await client.query("UPDATE table_sessions SET status = 'completed', updated_at = now() WHERE id = $1", [visitId])
            cleared = true
          }
        }
      }
    }
    await client.query('COMMIT')
    return cleared
  } catch {
    await client.query('ROLLBACK').catch(() => {})
    warn('[Tables] Automatic clear did not complete; manual clear remains available.')
    return false
  }
}
