begin;
set local lock_timeout = '4s';

alter table public.orders
  add column if not exists santa_trial_state text
    check (santa_trial_state is null or (
      template_slug = 'ded_moroz_greeting' and app_user_id is not null
      and santa_trial_state in ('reserved','submitting','used','released')
    )),
  add column if not exists vk_generation_claimed_at timestamptz;

create unique index if not exists orders_one_active_santa_trial
  on public.orders(app_user_id, template_slug)
  where santa_trial_state in ('reserved','submitting','used');

create or replace function public.reserve_santa_trial(
  p_user_id uuid, p_order_id uuid, p_cover text, p_options jsonb
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner public.app_users%rowtype;
  existing public.orders%rowtype;
begin
  select * into owner from public.app_users where id=p_user_id for update;
  if not found or p_options->>'duration' is distinct from '5' then
    raise exception 'Invalid trial request';
  end if;
  if not exists(select 1 from public.templates where slug='ded_moroz_greeting' and is_active) then
    raise exception 'Santa template unavailable';
  end if;
  select * into existing from public.orders where id=p_order_id;
  if found then
    if existing.app_user_id is distinct from p_user_id or existing.santa_trial_state is null
       or existing.template_options is distinct from p_options then raise exception 'Invalid trial request'; end if;
    return pg_catalog.jsonb_build_object('order_id',existing.id,'status',existing.status,'charged_tokens',0,
      'balance_tokens',owner.balance_tokens);
  end if;
  if exists(select 1 from public.orders where app_user_id=p_user_id and template_slug='ded_moroz_greeting'
    and santa_trial_state in ('reserved','submitting','used')) then
    return '{"unavailable":true}'::jsonb;
  end if;
  insert into public.orders(id,app_user_id,telegram_user_id,template_slug,original_photo_url,
    original_photo_urls,selected_resolution,template_options,status,paid,paid_at,price_rub,santa_trial_state)
  values(p_order_id,p_user_id,owner.telegram_user_id,'ded_moroz_greeting',p_cover,
    (pg_catalog.jsonb_populate_record(null::public.orders,'{"original_photo_urls":[]}')).original_photo_urls,
    '720p',p_options,'processing',true,pg_catalog.now(),0,'reserved');
  return pg_catalog.jsonb_build_object('order_id',p_order_id,'status','processing','charged_tokens',0,
    'balance_tokens',owner.balance_tokens);
end;
$$;
revoke all on function public.reserve_santa_trial(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_santa_trial(uuid,uuid,text,jsonb) to service_role;

create or replace function public.claim_santa_generation_goal(p_user_id uuid, p_order_id uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare outcome text;
begin
  update public.orders o set vk_generation_claimed_at=pg_catalog.now()
    where o.id=p_order_id and o.app_user_id=p_user_id and o.template_slug='ded_moroz_greeting'
      and o.status='completed' and o.paid and o.provider_request_id is not null
      and o.video_url ~ '^https://' and o.vk_generation_claimed_at is null;
  if found then return 'ready'; end if;
  select case when vk_generation_claimed_at is not null then 'claimed'
    when status in ('failed','subscription_required') then 'unavailable' else 'pending' end
    into outcome from public.orders
    where id=p_order_id and app_user_id=p_user_id and template_slug='ded_moroz_greeting';
  return coalesce(outcome,'unavailable');
end;
$$;
revoke all on function public.claim_santa_generation_goal(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_santa_generation_goal(uuid,uuid) to service_role;

notify pgrst, 'reload schema';
commit;
