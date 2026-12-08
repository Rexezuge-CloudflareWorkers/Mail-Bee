-- Human-readable forwarding log: keep the original Subject and From headers
-- alongside each processed message so the dashboard can show what was
-- forwarded instead of only the provider message id. Both stay NULL for rows
-- recorded before this migration and for messages whose headers could not be
-- parsed; the UI falls back to the provider id in that case.
--
-- Applied before the code that reads these columns. SQLite/D1 cannot drop or
-- retype a column in place, so every change here is additive.

ALTER TABLE processed_messages ADD COLUMN subject TEXT;
ALTER TABLE processed_messages ADD COLUMN sender TEXT;
