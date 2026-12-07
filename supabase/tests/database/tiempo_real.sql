begin;

-- Panel en vivo (#20): la tabla tickets está en la publicación de Realtime.

select plan(1);

select ok(
  exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets'
  ),
  '01 los cambios de tickets se publican por Supabase Realtime');

select * from finish();
rollback;
