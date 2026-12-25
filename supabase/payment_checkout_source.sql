-- Apply BEFORE deploying the global Robokassa return router.
-- NULL deliberately means historical/unknown, never infer from a Telegram ID.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
alter table public.token_payments add column if not exists checkout_source text;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.token_payments'::regclass
      and conname = 'token_payments_checkout_source_check'
  ) then
    alter table public.token_payments add constraint token_payments_checkout_source_check
      check (checkout_source is null or checkout_source in ('web','telegram')) not valid;
  end if;
end
$$;
alter table public.token_payments validate constraint token_payments_checkout_source_check;
commit;
notify pgrst, 'reload schema';
