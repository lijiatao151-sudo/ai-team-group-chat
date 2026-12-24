CREATE TABLE connections (
  member_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'not_started',
  account_label TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
