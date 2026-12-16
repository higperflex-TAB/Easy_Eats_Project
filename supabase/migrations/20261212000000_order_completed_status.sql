-- Terminal "food left the counter" status.
--
-- Kept in its own migration because a newly added enum value cannot be used in
-- the same transaction that added it. The functions that write `completed` live
-- in the following migration.
alter type public.order_status add value if not exists 'completed';
