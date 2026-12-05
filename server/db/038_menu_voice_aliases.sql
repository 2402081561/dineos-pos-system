-- Internal spoken names. No changes to customer-facing names or order history.
ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS voice_aliases jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.menu_items
  ADD CONSTRAINT menu_items_voice_aliases_shape
  CHECK (
    CASE WHEN jsonb_typeof(voice_aliases) = 'array'
      THEN jsonb_array_length(voice_aliases) <= 20
      ELSE false
    END
  );
