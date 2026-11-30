-- LTP Factory Superapp — name + 4-digit PIN login. Run after 003_seed.sql. Safe to re-run.
-- How it works: the login screen calls pin_login(name id, PIN). If the PIN is right, the database hands back
-- that person's long random password and the app signs in with it. 5 wrong PINs lock that name for 15 minutes.
create extension if not exists pgcrypto with schema extensions;

alter table staff_secret add column if not exists must_change boolean not null default true;

create or replace function pin_login(p_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s staff_secret; st staff; em text;
begin
  select * into st from staff where id = p_id and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  select * into s from staff_secret where staff_id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'no_pin'); end if;
  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'until', s.locked_until);
  end if;
  if s.pin_hash <> crypt(p_pin, s.pin_hash) then
    update staff_secret set fails = fails + 1,
      locked_until = case when fails + 1 >= 5 then now() + interval '15 minutes' else null end
      where staff_id = p_id;
    return jsonb_build_object('ok', false, 'why', 'wrong', 'left', greatest(0, 4 - s.fails));
  end if;
  update staff_secret set fails = 0, locked_until = null where staff_id = p_id;
  select email into em from auth.users where id = p_id;
  return jsonb_build_object('ok', true, 'email', em, 'pw', s.login_pw, 'must_change', s.must_change);
end $$;
revoke all on function pin_login(uuid, text) from public;
grant execute on function pin_login(uuid, text) to anon, authenticated;

-- signed-in person changes their own PIN (first login, or any time)
create or replace function change_my_pin(p_old text, p_new text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_new !~ '^\d{4}$' then raise exception 'PIN must be 4 digits'; end if;
  update staff_secret set pin_hash = crypt(p_new, gen_salt('bf')), must_change = false, fails = 0, locked_until = null
   where staff_id = auth.uid() and pin_hash = crypt(p_old, pin_hash);
  return found;
end $$;
revoke all on function change_my_pin(text, text) from public;
grant execute on function change_my_pin(text, text) to authenticated;

-- used only by the staff-admin function (service role): set someone's PIN, they must change it at next login
create or replace function admin_set_pin(p_id uuid, p_pin text, p_pw text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^\d{4}$' then raise exception 'PIN must be 4 digits'; end if;
  insert into staff_secret(staff_id, pin_hash, login_pw, must_change)
  values (p_id, crypt(p_pin, gen_salt('bf')), coalesce(p_pw, encode(gen_random_bytes(24), 'base64')), true)
  on conflict (staff_id) do update set pin_hash = excluded.pin_hash, must_change = true, fails = 0, locked_until = null,
    login_pw = coalesce(p_pw, staff_secret.login_pw);
end $$;
revoke all on function admin_set_pin(uuid, text, text) from public, anon, authenticated;
grant execute on function admin_set_pin(uuid, text, text) to service_role;
