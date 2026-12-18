begin;
set local lock_timeout='3s';
alter table public.custom_generations
 drop constraint custom_generations_duration_check,
 drop constraint custom_generations_billed_seconds_check,
 add constraint custom_generations_duration_check check (case
 when model_snapshot->>'kind'='photo' then duration=0
 when model_key='wan_edit' or model_snapshot->'media'->>'edit'='true' then duration between 1 and 45
 when left(model_key,4)='wan_' or model_snapshot ? 'media' then duration between 2 and 45
 else duration between 4 and 30 end),
 add constraint custom_generations_billed_seconds_check check (case
 when model_snapshot->>'kind'='photo' then billed_seconds=0
 when left(model_key,4)='wan_' or model_snapshot ? 'media' then billed_seconds between 1 and 90
 else billed_seconds>=4 end);
commit;
