-- Read-only. Run in SQL Editor after the migration.
select
  (select count(*) from tishe_private.venues where origin='catalog') as original_places,
  (select count(*) from tishe_private.venues where origin='catalog' and original->>'point' is not null) as original_points,
  (select count(*) from public.places where status='published') as published,
  (select relrowsecurity from pg_class where oid='public.places'::regclass) as rls,
  exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='places') as realtime,
  has_table_privilege('anon','public.places','select') as public_read,
  not has_table_privilege('anon','public.places','insert,update,delete,truncate') as no_public_write,
  not has_table_privilege('authenticated','public.places','insert,update,delete,truncate') as no_user_write,
  not has_schema_privilege('anon','tishe_private','usage') as private_schema_locked,
  not has_function_privilege('anon','public.tishe_submit(text,jsonb)','execute') as no_public_submit,
  not has_function_privilege('authenticated','public.tishe_forget(text)','execute') as no_public_delete,
  has_function_privilege('service_role','public.tishe_submit(text,jsonb)','execute') as server_submit;
