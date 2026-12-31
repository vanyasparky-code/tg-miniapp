begin;
set local lock_timeout='4s';

alter table public.orders add column if not exists parody_stage text;
alter table public.orders add column if not exists parody_state jsonb;
create index if not exists orders_parody_queue on public.orders(parody_stage, created_at)
  where template_slug='putin_greeting' and status='processing';

insert into public.templates(slug,title,description,video_prompt,photo_prompt,price_rub,is_active,cover_url,
  generation_mode,required_photo_count,photo_rules,available_resolutions,photo_model,video_model,aspect_ratio,duration,resolution)
values ('putin_greeting','Поздравление от Путина','ИИ-пародия • не официальное обращение','','',32,false,'https://redaktop.pro/assets/redaktop-logo.png',
  'minimax_parody_greeting',0,'[]','["720p"]','none','minimax_h3_highspeed','16:9',5,'720p')
on conflict (slug) do nothing;

create or replace function public.reserve_parody_order(
  p_user_id uuid, p_order_id uuid, p_tokens integer, p_parts jsonb, p_cover text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare u public.app_users%rowtype; o public.orders%rowtype; balance bigint;
begin
  select * into u from public.app_users where id=p_user_id for update;
  if not found or p_order_id is null or p_tokens<=0 or p_parts is null
    or pg_catalog.jsonb_typeof(p_parts)<>'array' or pg_catalog.jsonb_array_length(p_parts) not between 1 and 3
    then raise exception 'Invalid parody order'; end if;
  if not exists(select 1 from public.templates where slug='putin_greeting' and is_active) then
    raise exception 'Parody template unavailable';
  end if;
  select * into o from public.orders where id=p_order_id;
  if found then
    if o.app_user_id is distinct from p_user_id or o.template_slug is distinct from 'putin_greeting'
       or o.template_options->'parts' is distinct from p_parts then raise exception 'Order replay mismatch'; end if;
    return pg_catalog.jsonb_build_object('order_id',o.id,'status',o.status,'charged_tokens',o.price_rub,'balance_tokens',u.balance_tokens);
  end if;
  if exists(select 1 from public.orders where app_user_id=p_user_id and template_slug='putin_greeting' and status='processing') then
    raise exception 'Parody order already in progress';
  end if;
  insert into public.orders(id,app_user_id,telegram_user_id,template_slug,status,paid,paid_at,
    price_rub,original_photo_url,template_options,selected_resolution,parody_stage,parody_state)
  values(p_order_id,p_user_id,u.telegram_user_id,'putin_greeting','processing',true,pg_catalog.now(),
    p_tokens,p_cover,pg_catalog.jsonb_build_object('parts',p_parts),'720p','segment:0:queued',
    pg_catalog.jsonb_build_object('videos','[]'::jsonb,'total',pg_catalog.jsonb_array_length(p_parts)));
  balance:=public.reserve_order_tokens(p_user_id,p_order_id,'putin_greeting',p_tokens);
  return pg_catalog.jsonb_build_object('order_id',p_order_id,'status','processing','charged_tokens',p_tokens,'balance_tokens',balance);
end;
$$;
revoke all on function public.reserve_parody_order(uuid,uuid,integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.reserve_parody_order(uuid,uuid,integer,jsonb,text) to service_role;

-- Refund and terminal status share one transaction and the existing wallet idempotency key.
create or replace function public.fail_parody_order(p_order_id uuid,p_stage text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.orders set status='failed',parody_stage='failed',
    error_message='Greeting generation failed',updated_at=pg_catalog.now()
    where id=p_order_id and template_slug='putin_greeting' and status='processing'
      and parody_stage=p_stage and video_url is null;
  if not found then return false; end if;
  perform public.refund_order_tokens(p_order_id,'parody_generation_failed');
  return true;
end;
$$;
revoke all on function public.fail_parody_order(uuid,text) from public, anon, authenticated;
grant execute on function public.fail_parody_order(uuid,text) to service_role;

create or replace function public.claim_parody_generation_goal(p_user_id uuid,p_order_id uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare outcome text;
begin
  update public.orders set vk_generation_claimed_at=pg_catalog.now()
    where id=p_order_id and app_user_id=p_user_id and template_slug='putin_greeting'
      and status='completed' and parody_stage='ready' and paid
      and video_url ~ '^https://' and vk_generation_claimed_at is null;
  if found then return 'ready'; end if;
  select case when vk_generation_claimed_at is not null then 'claimed'
    when status='failed' then 'unavailable' else 'pending' end into outcome
    from public.orders where id=p_order_id and app_user_id=p_user_id and template_slug='putin_greeting';
  return coalesce(outcome,'unavailable');
end;
$$;
revoke all on function public.claim_parody_generation_goal(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_parody_generation_goal(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
