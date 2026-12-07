-- Panel en vivo (#20): publica los cambios de public.tickets por Supabase
-- Realtime. La app escucha INSERT, UPDATE y DELETE y vuelve a pedir la lista.
--
-- Realtime respeta las políticas RLS de tickets: cada usuario solo recibe
-- avisos de las filas que puede ver. Idempotente: si la tabla ya está en la
-- publicación (por ejemplo, activada desde la web de Supabase), no hace nada.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets'
     ) then
    alter publication supabase_realtime add table public.tickets;
  end if;
end $$;
