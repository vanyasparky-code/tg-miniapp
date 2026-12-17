begin;
set local lock_timeout='3s';
create table public.generation_models (
 id uuid primary key default gen_random_uuid(),
 revision integer not null default 1,
 published boolean not null default false,
 config jsonb not null check(jsonb_typeof(config)='object')
);
create unique index live_mode on public.generation_models ((config->>'kind'),(config->>'label'),(config->>'mode')) where published;
alter table public.generation_models enable row level security;
revoke all on public.generation_models from public,anon,authenticated,service_role,redaktop_panel;
grant select on public.generation_models to service_role,redaktop_panel;
grant insert(config,published),update(config,published,revision) on public.generation_models to redaktop_panel;
create policy manage_models on public.generation_models for all to redaktop_panel using(true) with check(true);
alter table public.custom_generations
 add column model_snapshot jsonb,
 drop constraint custom_generations_duration_check,
 drop constraint custom_generations_billed_seconds_check,
 drop constraint custom_generations_resolution_check,
 drop constraint custom_generations_output_format_check,
 add constraint custom_generations_duration_check check (case
 when model_snapshot->>'kind'='photo' then duration=0
 when model_key='wan_edit' then duration between 1 and 45
 when left(model_key,4)='wan_' then duration between 2 and 45
 else duration between 4 and 30 end),
 add constraint custom_generations_billed_seconds_check check (case
 when model_snapshot->>'kind'='photo' then billed_seconds=0
 when left(model_key,4)='wan_' then billed_seconds between 1 and 90 else billed_seconds>=4 end),
 add constraint custom_generations_resolution_check check (resolution in ('480p','720p','1080p','4k') or (model_snapshot is not null and resolution in ('1k','2k','default'))),
 add constraint custom_generations_output_format_check check (output_format in ('mp4','mov') or (model_snapshot is not null and output_format='image')),
 drop constraint custom_generations_model_key_check,
 add constraint custom_generations_model_key_check check (
 (model_key ~ '^api_[0-9a-f-]{36}_[0-9]+$' and model_snapshot is not null)
 or model_key in ('genjutsu_motion','genjutsu_object','genjutsu_restyle','seedance_2_reference',
 'seedance_2_5_text','seedance_2_5_image','seedance_2_5_reference','seedance_2_5_edit',
 'wan_text','wan_image','wan_reference','wan_edit','wan_extend'));
notify pgrst,'reload schema';
commit;
