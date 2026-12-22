begin;
set local lock_timeout='3s';
alter table public.custom_generations
 drop constraint custom_generations_model_key_check,
 add constraint custom_generations_model_key_check check (
 (model_key ~ '^api_[0-9a-f-]{36}_[0-9]+$' and model_snapshot is not null)
 or model_key in ('genjutsu_motion','genjutsu_object','genjutsu_restyle','seedance_2_reference',
 'seedance_2_5_text','seedance_2_5_image','seedance_2_5_reference','seedance_2_5_edit',
 'wan_text','wan_image','wan_reference','wan_edit','wan_extend',
 'magi_text','magi_image','magi_reference',
 'wan_prime_text','wan_prime_image','wan_prime_reference',
 'muse_text','muse_reference','muse_edit','muse_extend'));
commit;
