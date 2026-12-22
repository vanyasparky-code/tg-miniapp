begin;
alter table public.custom_generations
  drop constraint if exists custom_generations_markup_multiplier_check,
  alter column markup_multiplier type numeric(14,4),
  add constraint custom_generations_markup_multiplier_check check (markup_multiplier > 1);
commit;
