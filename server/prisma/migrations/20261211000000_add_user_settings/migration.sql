-- Per-user display preferences (Settings → Appearance and Layout).
ALTER TABLE "User" ADD COLUMN "settings" JSONB;
