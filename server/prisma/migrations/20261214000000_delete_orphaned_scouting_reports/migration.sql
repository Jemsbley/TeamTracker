-- Scouting reports left with no roster and no creator (their roster and the
-- account that made them were both deleted) can't be reached by anyone. The
-- API now deletes them as they're orphaned; this clears the existing ones.
DELETE FROM "ScoutingReport" WHERE "rosterId" IS NULL AND "userId" IS NULL;
