-- Brand-wise product photo galleries for model-specific SEO pages.
-- Additive only: does not alter orders, payments, products, or existing media.
create table if not exists public.brand_gallery_photos (
  id uuid primary key default gen_random_uuid(),
  brand text not null check (length(trim(brand)) > 0),
  image_url text not null,
  storage_path text not null unique,
  alt_text text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists brand_gallery_photos_public_order_idx
  on public.brand_gallery_photos (brand, is_active, sort_order, created_at);

alter table public.brand_gallery_photos enable row level security;

grant select on public.brand_gallery_photos to anon, authenticated;
grant insert, update, delete on public.brand_gallery_photos to authenticated;

drop policy if exists "Public can view active brand gallery photos" on public.brand_gallery_photos;
create policy "Public can view active brand gallery photos"
  on public.brand_gallery_photos for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Admins manage brand gallery photos" on public.brand_gallery_photos;
create policy "Admins manage brand gallery photos"
  on public.brand_gallery_photos for all
  to authenticated
  using (is_keycase_admin())
  with check (is_keycase_admin());
