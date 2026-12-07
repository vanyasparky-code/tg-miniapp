begin;

alter table public.app_users
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

alter table public.orders
  add column if not exists app_user_id uuid references public.app_users(id) on delete restrict,
  alter column telegram_user_id drop not null;

alter table public.custom_generations alter column telegram_user_id drop not null;
alter table public.token_payments alter column telegram_user_id drop not null;

create index if not exists orders_app_user_created_idx
  on public.orders(app_user_id, created_at desc) where app_user_id is not null;

alter table public.orders enable row level security;
drop policy if exists "Web orders are accessible only through the server" on public.orders;
create policy "Web orders are accessible only through the server"
  on public.orders as restrictive for all to public
  using (app_user_id is null)
  with check (app_user_id is null);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'web-uploads', 'web-uploads', false, 209715200,
  array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm']
)
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Web uploads belong to the signed-in user" on storage.objects;
create policy "Web uploads belong to the signed-in user"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'web-uploads'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and cardinality(storage.foldername(name)) = 1
  );

-- Existing media policies must never grant access to this private bucket.
drop policy if exists "Restrict access to web uploads" on storage.objects;
create policy "Restrict access to web uploads"
  on storage.objects as restrictive for all to public
  using (bucket_id <> 'web-uploads' or (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id <> 'web-uploads' or (storage.foldername(name))[1] = (select auth.uid()::text));

commit;
