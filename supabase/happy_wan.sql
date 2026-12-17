begin;
set local lock_timeout='3s';
alter table public.custom_generations
  add column wan_media jsonb,
  drop constraint custom_generations_model_key_check,
  drop constraint custom_generations_duration_check,
  drop constraint custom_generations_billed_seconds_check,
  drop constraint custom_generations_aspect_ratio_check,
  add constraint custom_generations_model_key_check check (model_key in (
    'genjutsu_motion','genjutsu_object','genjutsu_restyle','seedance_2_reference',
    'seedance_2_5_text','seedance_2_5_image','seedance_2_5_reference','seedance_2_5_edit',
    'wan_text','wan_image','wan_reference','wan_edit','wan_extend')),
  add constraint custom_generations_duration_check check (case
    when model_key='wan_edit' then duration between 1 and 45
    when left(model_key,4)='wan_' then duration between 2 and 45
    else duration between 4 and 30 end),
  add constraint custom_generations_billed_seconds_check check (case
    when left(model_key,4)='wan_' then billed_seconds between 1 and 90 else billed_seconds>=4 end),
  add constraint custom_generations_aspect_ratio_check check (
    aspect_ratio in ('16:9','4:3','1:1','3:4','9:16','21:9') or
    (left(model_key,4)='wan_' and aspect_ratio='auto'));
commit;
