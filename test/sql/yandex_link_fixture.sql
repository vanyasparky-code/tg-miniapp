-- Run ONLY in a new disposable PostgreSQL database for isolated review.
-- No private production data. Minimal schemas/foreign keys matching referenced columns.
do $$begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end$$;
create schema auth;create schema storage;
create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz);
create table auth.identities(user_id uuid not null references auth.users(id),provider text not null);
create table public.app_users(id uuid primary key,auth_user_id uuid unique references auth.users(id),telegram_user_id text unique,balance_tokens bigint not null default 0 check(balance_tokens>=0));
create table public.token_payments(id uuid primary key,user_id uuid not null references public.app_users(id),status text);
create table public.wallet_transactions(id uuid primary key,user_id uuid not null references public.app_users(id));
create table public.generation_charges(id uuid primary key,user_id uuid not null references public.app_users(id));
create table public.orders(id uuid primary key,app_user_id uuid references public.app_users(id));
create table public.custom_generations(id uuid primary key,user_id uuid not null references public.app_users(id));
create table storage.objects(id uuid primary key,bucket_id text,name text);

insert into auth.users values
 ('10000000-0000-4000-8000-000000000001','alpha.test@yandex.ru',now()),
 ('20000000-0000-4000-8000-000000000001','yandex-'||repeat('a',48)||'@social.invalid',now()),
 ('10000000-0000-4000-8000-000000000002','beta.test@yandex.ru',now()),
 ('20000000-0000-4000-8000-000000000002','yandex-'||repeat('b',48)||'@social.invalid',now()),
 ('10000000-0000-4000-8000-000000000003','gamma.test@yandex.ru',now()),
 ('20000000-0000-4000-8000-000000000003','yandex-'||repeat('c',48)||'@social.invalid',now()),
 ('10000000-0000-4000-8000-000000000004','delta.test@yandex.ru',null),
 ('20000000-0000-4000-8000-000000000004','yandex-'||repeat('d',48)||'@social.invalid',now()),
 ('10000000-0000-4000-8000-000000000005','external@example.invalid',now()),
 ('20000000-0000-4000-8000-000000000005','yandex-'||repeat('e',48)||'@social.invalid',now()),
 ('10000000-0000-4000-8000-000000000006','epsilon.test@yandex.ru',now()),
 ('20000000-0000-4000-8000-000000000006','yandex-'||repeat('f',48)||'@social.invalid',now());
insert into auth.identities select id,'email' from auth.users;
insert into public.app_users select ('30000000-0000-4000-8000-'||right(id::text,12))::uuid,id,null,1 from auth.users where left(id::text,1)='1';
insert into public.app_users select ('40000000-0000-4000-8000-'||right(id::text,12))::uuid,id,null,0 from auth.users where left(id::text,1)='2';
-- b and c are reserved for two-session concurrency tests. a positive; d unconfirmed; e foreign; f pre-existing upload conflict.
insert into storage.objects values ('50000000-0000-4000-8000-000000000006','web-uploads','20000000-0000-4000-8000-000000000006/example.mp4');
