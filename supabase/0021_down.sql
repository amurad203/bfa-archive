-- Undo 0021_merge_coaches_referees.sql. Kept outside migrations/ on purpose.
-- Removes the two merge functions and the coaches audit trigger (history rows
-- already recorded stay). Merges already done are not reversed.
begin;
drop trigger if exists audit_coaches on coaches;
drop function if exists merge_coaches(uuid, uuid);
drop function if exists merge_referees(uuid, uuid);
commit;
