-- Quick check that the setup is complete. Every line should say ok = true.
select 'tables'     as what, count(*) as found, count(*) >= 21 as ok from information_schema.tables where table_schema='public' and table_type='BASE TABLE'
union all select 'clients',     count(*), count(*) = 10 from clients
union all select 'departments', count(*), count(*) = 10 from departments
union all select 'stock items', count(*), count(*) = 46 from stock_items
union all select 'manuals',     count(*), count(*) = 32 from manuals
union all select 'settings',    count(*), count(*) >= 28 from app_config
union all select 'PIN login',   count(*), count(*) = 3 from pg_proc where proname in ('pin_login','change_my_pin','admin_set_pin')
union all select 'amend marks', count(*), count(*) = 7 from pg_trigger where tgname = 'amend'
union all select 'photo store', count(*), count(*) = 1 from storage.buckets where id = 'photos';
