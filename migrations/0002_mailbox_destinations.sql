-- Per-mailbox forwarding destinations: a mailbox keeps email forwarding, gains
-- a Telegram chat destination, or uses both channels independently.
--
-- Applied before the code that reads these columns. SQLite/D1 cannot drop or
-- retype a column in place, so every change here is additive.

ALTER TABLE connected_applications
    ADD COLUMN forwarding_destination TEXT NOT NULL DEFAULT 'email'
    CHECK (forwarding_destination IN ('email', 'telegram', 'both'));

CREATE TABLE IF NOT EXISTS telegram_destinations (
    application_id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    bot_username TEXT NOT NULL DEFAULT '',
    encrypted_bot_token TEXT NOT NULL,
    bot_token_iv TEXT NOT NULL,
    last_delivered_at INTEGER,
    last_error TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (application_id) REFERENCES connected_applications(application_id) ON DELETE CASCADE
);

-- One processed_messages row per provider message; each channel records its own
-- outcome here. `status` still means "forwarded" when summarized, as in 0001.
ALTER TABLE processed_messages ADD COLUMN telegram_status TEXT;
ALTER TABLE processed_messages ADD COLUMN telegram_error_message TEXT;
ALTER TABLE processed_messages ADD COLUMN telegram_sent_at INTEGER;
