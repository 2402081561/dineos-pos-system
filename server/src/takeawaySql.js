export const takeawayApprovalRequiredSql = `COALESCE((to_jsonb(orders)->>'takeaway_approval_required')::boolean, false)`
export const awaitingTakeawaySql = `(${takeawayApprovalRequiredSql} AND to_jsonb(orders)->>'pickup_estimated_at' IS NULL)`
