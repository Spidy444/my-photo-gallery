-- Run this entire script in Supabase Dashboard -> SQL Editor -> New query.
-- Creates public-read albums/photos and owner-only write access.
-- Create the first admin user in Authentication -> Users before logging in on the site.

create extension if not exists pgcrypto;

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  storage_path text not null unique,
  folder_id uuid references public.folders(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.folders enable row level security;
alter table public.photos enable row level security;

drop policy if exists "Anyone can view folders" on public.folders;
create policy "Anyone can view folders" on public.folders
  for select using (true);

drop policy if exists "Admins can add folders" on public.folders;
create policy "Admins can add folders" on public.folders
  for insert to authenticated with check (true);

drop policy if exists "Admins can edit folders" on public.folders;
create policy "Admins can edit folders" on public.folders
  for update to authenticated using (true) with check (true);

drop policy if exists "Admins can delete folders" on public.folders;
create policy "Admins can delete folders" on public.folders
  for delete to authenticated using (true);

drop policy if exists "Anyone can view photos" on public.photos;
create policy "Anyone can view photos" on public.photos
  for select using (true);

drop policy if exists "Admins can add photos" on public.photos;
create policy "Admins can add photos" on public.photos
  for insert to authenticated with check (true);

drop policy if exists "Admins can edit photos" on public.photos;
create policy "Admins can edit photos" on public.photos
  for update to authenticated using (true) with check (true);

drop policy if exists "Admins can delete photos" on public.photos;
create policy "Admins can delete photos" on public.photos
  for delete to authenticated using (true);

-- Public bucket means anyone can view/download image URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery-photos', 'gallery-photos', true, 10485760,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set
  public = true,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "Anyone can view gallery images" on storage.objects;
create policy "Anyone can view gallery images" on storage.objects
  for select using (bucket_id = 'gallery-photos');

drop policy if exists "Admins can upload gallery images" on storage.objects;
create policy "Admins can upload gallery images" on storage.objects
  for insert to authenticated with check (bucket_id = 'gallery-photos');

drop policy if exists "Admins can update gallery images" on storage.objects;
create policy "Admins can update gallery images" on storage.objects
  for update to authenticated using (bucket_id = 'gallery-photos')
  with check (bucket_id = 'gallery-photos');

drop policy if exists "Admins can delete gallery images" on storage.objects;
create policy "Admins can delete gallery images" on storage.objects
  for delete to authenticated using (bucket_id = 'gallery-photos');

-- IMPORTANT: In Supabase Authentication settings, disable public sign-ups after
-- creating your own admin user. Otherwise visitors could create accounts.
