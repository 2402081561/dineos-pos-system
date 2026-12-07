ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS takeaway_approval_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pickup_estimated_at timestamptz;
