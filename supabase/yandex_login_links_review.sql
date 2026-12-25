-- REVIEW / isolated staging only. Do not apply to production before full-flow and concurrency verification.
-- All mutations require trusted service-role RPC, a successful browser-bound Yandex OAuth attempt,
-- and a separately authenticated confirmed email account; the application checks both proofs.
begin;
create schema if not exists redaktop_private;
revoke all on schema redaktop_private from public, anon, authenticated;

create table if not exists redaktop_private.yandex_login_links (
  subject_hash text primary key check (subject_hash ~ '^[0-9a-f]{48}$'),
  target_auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  source_auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (source_auth_user_id <> target_auth_user_id)
);
alter table redaktop_private.yandex_login_links enable row level security;
revoke all on redaktop_private.yandex_login_links from public, anon, authenticated, service_role;

-- Only explicit, confirmed @yandex.ru mailbox. Yandex documents dot/hyphen equivalence;
-- no domains, plus-addresses, external default_email or display-name matching.
create or replace function redaktop_private.native_yandex_login(p_login text)
returns text language sql immutable strict set search_path = '' as $$
  select case when pg_catalog.length(p_login) <= 64
    and pg_catalog.lower(p_login) ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'
    then pg_catalog.replace(pg_catalog.lower(p_login),'.','-') end;
$$;
create or replace function redaktop_private.native_yandex_mailbox(p_email text)
returns text language sql immutable strict set search_path = '' as $$
  select case when pg_catalog.lower(pg_catalog.split_part(p_email,'@',2))='yandex.ru'
    and pg_catalog.split_part(p_email,'@',3)=''
    and pg_catalog.length(p_email)-pg_catalog.length(pg_catalog.replace(p_email,'@',''))=1
    then redaktop_private.native_yandex_login(pg_catalog.split_part(p_email,'@',1)) end;
$$;

-- Reject source accounts with ANY existing app-user FK reference, plus balance or uploaded web files.
-- Dynamic catalog lookup fails closed for unknown composite FK references.
create or replace function redaktop_private.yandex_source_conflict(p_source_auth_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare source_id uuid; source_balance bigint; source_tg text; fk record; has_reference boolean;
begin
  if p_source_auth_id is null then return false; end if;
  if exists(select 1 from storage.objects where bucket_id='web-uploads' and pg_catalog.split_part(name,'/',1)=p_source_auth_id::text) then return true; end if;
  select id,balance_tokens,telegram_user_id into source_id,source_balance,source_tg from public.app_users where auth_user_id=p_source_auth_id;
  if source_id is null then return false; end if;
  if source_balance <> 0 or source_tg is not null then return true; end if;
  for fk in select n.nspname as schema_name, c.relname as table_name, a.attname as col_name,
      pg_catalog.cardinality(k.conkey) as nkeys, pg_catalog.cardinality(k.confkey) as target_keys,
      target_a.attname as target_col
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid=k.conrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
    join pg_catalog.pg_attribute target_a on target_a.attrelid=k.confrelid and target_a.attnum=k.confkey[1]
    where k.contype='f' and k.confrelid='public.app_users'::regclass
  loop
    if fk.nkeys<>1 or fk.target_keys<>1 or fk.target_col<>'id' then return true; end if;
    execute pg_catalog.format('select exists(select 1 from %I.%I where %I=$1)',fk.schema_name,fk.table_name,fk.col_name)
      into has_reference using source_id;
    if has_reference then return true; end if;
  end loop;
  return false;
end;
$$;

create or replace function public.redaktop_yandex_lookup(p_subject_hash text)
returns jsonb language sql security definer set search_path='' as $$
  select coalesce((select pg_catalog.jsonb_build_object('target_auth_user_id',target_auth_user_id) from redaktop_private.yandex_login_links where subject_hash=p_subject_hash),'{}'::jsonb);
$$;

create or replace function public.redaktop_yandex_candidates(p_native_login text)
returns boolean language sql security definer set search_path='' as $$
  select exists(select 1 from auth.users u where u.email_confirmed_at is not null
    and redaktop_private.native_yandex_mailbox(u.email)=redaktop_private.native_yandex_login(p_native_login)
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='email'));
$$;

create or replace function public.redaktop_yandex_preflight(p_subject_hash text,p_native_login text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; source uuid; existing_target uuid;
begin
  if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{48}$' or redaktop_private.native_yandex_login(p_native_login) is null
    or redaktop_private.native_yandex_mailbox(p_email) is distinct from redaktop_private.native_yandex_login(p_native_login) then
    return '{"status":"not_eligible"}'::jsonb;
  end if;
  if (select count(*) from auth.users u where pg_catalog.lower(u.email)=pg_catalog.lower(p_email))<>1 then return '{"status":"not_eligible"}'::jsonb; end if;
  select u.id into target from auth.users u where pg_catalog.lower(u.email)=pg_catalog.lower(p_email)
    and u.email_confirmed_at is not null and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='email');
  if target is null then return '{"status":"not_eligible"}'::jsonb; end if;
  select target_auth_user_id into existing_target from redaktop_private.yandex_login_links where subject_hash=p_subject_hash;
  if existing_target is not null and existing_target<>target then return '{"status":"conflict"}'::jsonb; end if;
  if exists(select 1 from redaktop_private.yandex_login_links where target_auth_user_id=target and subject_hash<>p_subject_hash) then return '{"status":"conflict"}'::jsonb; end if;
  select id into source from auth.users where email='yandex-'||p_subject_hash||'@social.invalid';
  if redaktop_private.yandex_source_conflict(source) then return '{"status":"conflict"}'::jsonb; end if;
  return pg_catalog.jsonb_build_object('status','ready','target_auth_user_id',target);
end;
$$;

-- One-time link commit. This RPC can only be reached by trusted service_role after the independent
-- Yandex OAuth and Supabase confirmed-email proofs. No data/balances are moved or deleted.
-- Source lock coordinates with BEFORE write guards on app_users, children, and web storage.
create or replace function public.redaktop_yandex_link_commit(p_subject_hash text,p_native_login text,p_target_auth_user_id uuid,p_source_auth_user_id uuid,p_expected_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target_email text; source_email text; existing_target uuid; existing_source uuid;
begin
  if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{48}$' or p_source_auth_user_id is null or p_target_auth_user_id is null or p_source_auth_user_id=p_target_auth_user_id
     or redaktop_private.native_yandex_login(p_native_login) is null
     or redaktop_private.native_yandex_mailbox(p_expected_email) is distinct from redaktop_private.native_yandex_login(p_native_login) then
    return '{"status":"not_eligible"}'::jsonb;
  end if;
  -- Guards depend on READ COMMITTED's fresh snapshots after advisory-lock waits.
  if pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Yandex link requires read committed isolation' using errcode='55000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('redaktop-yandex-source:'||p_source_auth_user_id::text,0));
  select email into source_email from auth.users where id=p_source_auth_user_id for share;
  if source_email is distinct from ('yandex-'||p_subject_hash||'@social.invalid') then return '{"status":"not_eligible"}'::jsonb; end if;
  select u.email into target_email from auth.users u where id=p_target_auth_user_id and u.email_confirmed_at is not null
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='email') for share;
  if pg_catalog.lower(target_email) is distinct from pg_catalog.lower(p_expected_email)
     or (select count(*) from auth.users u where pg_catalog.lower(u.email)=pg_catalog.lower(p_expected_email))<>1 then return '{"status":"not_eligible"}'::jsonb; end if;
  select target_auth_user_id,source_auth_user_id into existing_target,existing_source from redaktop_private.yandex_login_links where subject_hash=p_subject_hash;
  if existing_target is not null then
    if existing_target=p_target_auth_user_id and existing_source=p_source_auth_user_id then return '{"status":"linked"}'::jsonb; end if;
    return '{"status":"conflict"}'::jsonb;
  end if;
  if redaktop_private.yandex_source_conflict(p_source_auth_user_id) then return '{"status":"conflict"}'::jsonb; end if;
  insert into redaktop_private.yandex_login_links(subject_hash,target_auth_user_id,source_auth_user_id)
    values(p_subject_hash,p_target_auth_user_id,p_source_auth_user_id) on conflict do nothing;
  select target_auth_user_id,source_auth_user_id into existing_target,existing_source from redaktop_private.yandex_login_links where subject_hash=p_subject_hash;
  if existing_target=p_target_auth_user_id and existing_source=p_source_auth_user_id then return '{"status":"linked"}'::jsonb; end if;
  return '{"status":"conflict"}'::jsonb;
end;
$$;

create or replace function public.redaktop_yandex_source_linked(p_auth_user_id uuid)
returns boolean language sql security definer set search_path='' as $$
  select exists(select 1 from redaktop_private.yandex_login_links l where l.source_auth_user_id=p_auth_user_id
    or exists(select 1 from auth.users u where u.id=p_auth_user_id and u.email=('yandex-'||l.subject_hash||'@social.invalid')));
$$;

-- Fences operate only on Yandex synthetic sources. In-flight writes either commit before the link
-- (making it conflict), or see the link and fail. Never remap financial or storage actions silently.
create or replace function redaktop_private.assert_yandex_source_open(p_auth_user_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare e text;
begin
  if p_auth_user_id is null then return; end if;
  select email into e from auth.users where id=p_auth_user_id;
  if coalesce(e,'') !~ '^yandex-[0-9a-f]{48}@social\.invalid$' and not exists(select 1 from redaktop_private.yandex_login_links where source_auth_user_id=p_auth_user_id) then return; end if;
  if pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Yandex source writes require read committed isolation' using errcode='55000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('redaktop-yandex-source:'||p_auth_user_id::text,0));
  if public.redaktop_yandex_source_linked(p_auth_user_id) then raise exception 'Linked Yandex profile is closed for writes' using errcode='55000'; end if;
end;
$$;
create or replace function redaktop_private.fence_yandex_app_user()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.auth_user_id is distinct from new.auth_user_id then perform redaktop_private.assert_yandex_source_open(old.auth_user_id); end if;
  perform redaktop_private.assert_yandex_source_open(new.auth_user_id);
  return new;
end;
$$;
drop trigger if exists redaktop_yandex_app_user_fence on public.app_users;
create trigger redaktop_yandex_app_user_fence before insert or update on public.app_users for each row execute function redaktop_private.fence_yandex_app_user();

create or replace function redaktop_private.fence_yandex_app_child()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner_auth uuid; owner_id uuid;
begin
  owner_id:=(pg_catalog.to_jsonb(new)->>tg_argv[0])::uuid;
  if owner_id is not null then
    select auth_user_id into owner_auth from public.app_users where id=owner_id;
    perform redaktop_private.assert_yandex_source_open(owner_auth);
  end if;
  return new;
end;
$$;
-- Install guards for every single-column FK currently referencing app_users(id), including payments, wallet,
-- orders and generation tables. New FK-dependent tables require this fence in their migration too.
do $$
declare fk record;
begin
  if exists(select 1 from pg_catalog.pg_constraint where contype='f' and confrelid='public.app_users'::regclass group by conrelid having count(*)>1) then raise exception 'Multiple app_users foreign keys on one table; review fences before deployment'; end if;
  for fk in select n.nspname as schema_name,c.relname as table_name,a.attname as col_name,
      pg_catalog.cardinality(k.conkey) as nkeys,pg_catalog.cardinality(k.confkey) as target_keys,target_a.attname as target_col
    from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid=k.conrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
    join pg_catalog.pg_attribute target_a on target_a.attrelid=k.confrelid and target_a.attnum=k.confkey[1]
    where k.contype='f' and k.confrelid='public.app_users'::regclass
  loop
    if fk.nkeys<>1 or fk.target_keys<>1 or fk.target_col<>'id' then raise exception 'Unexpected app_users foreign key; review fences before deployment'; end if;
    execute pg_catalog.format('drop trigger if exists redaktop_yandex_child_fence on %I.%I',fk.schema_name,fk.table_name);
    execute pg_catalog.format('create trigger redaktop_yandex_child_fence before insert or update on %I.%I for each row execute function redaktop_private.fence_yandex_app_child(%L)',fk.schema_name,fk.table_name,fk.col_name);
  end loop;
end $$;

create or replace function redaktop_private.fence_yandex_web_upload()
returns trigger language plpgsql security definer set search_path='' as $$
declare folder text;
begin
  if new.bucket_id='web-uploads' then
    folder=pg_catalog.split_part(new.name,'/',1);
    if folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then perform redaktop_private.assert_yandex_source_open(folder::uuid); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists redaktop_yandex_upload_fence on storage.objects;
create trigger redaktop_yandex_upload_fence before insert or update on storage.objects for each row execute function redaktop_private.fence_yandex_web_upload();

revoke all on function redaktop_private.native_yandex_login(text),redaktop_private.native_yandex_mailbox(text),redaktop_private.yandex_source_conflict(uuid),redaktop_private.assert_yandex_source_open(uuid),redaktop_private.fence_yandex_app_user(),redaktop_private.fence_yandex_app_child(),redaktop_private.fence_yandex_web_upload() from public,anon,authenticated,service_role;
revoke all on function public.redaktop_yandex_lookup(text),public.redaktop_yandex_candidates(text),public.redaktop_yandex_preflight(text,text,text),public.redaktop_yandex_link_commit(text,text,uuid,uuid,text),public.redaktop_yandex_source_linked(uuid) from public,anon,authenticated;
grant execute on function public.redaktop_yandex_lookup(text),public.redaktop_yandex_candidates(text),public.redaktop_yandex_preflight(text,text,text),public.redaktop_yandex_link_commit(text,text,uuid,uuid,text),public.redaktop_yandex_source_linked(uuid) to service_role;
commit;
