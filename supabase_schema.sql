-- ============================================================================
-- MiniLikha Store — Supabase Database Schema
-- Run this once in your Supabase Dashboard -> SQL Editor to enable full
-- database persistence for Login/Accounts, Cart, Checkout, Profile,
-- Order Tracking, Wishlist, Contact Messages, and Store Settings.
-- ============================================================================

-- 1. Customer Profiles (linked to Supabase Auth users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text default '',
  street text default '',
  barangay text default '',
  city text default 'Bacolod City',
  province text default 'Negros Occidental',
  postal_code text default '6100',
  address_notes text default '',
  role text not null default 'customer',
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Persistent Shopping Cart Items
create table if not exists public.cart_items (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id bigint not null,
  variant text not null default 'Default',
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id, variant)
);

-- 3. Persistent Wishlist Items
create table if not exists public.wishlist_items (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id bigint not null,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

-- 4. Promo Codes
create table if not exists public.promo_codes (
  id bigint generated always as identity primary key,
  code text not null unique,
  discount_type text not null default 'percent' check (discount_type in ('percent', 'fixed')),
  discount_value numeric not null default 0,
  usage_limit integer not null default 100,
  times_used integer not null default 0,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

insert into public.promo_codes (code, discount_type, discount_value, usage_limit, is_active, expires_at)
values ('LIKHA10', 'percent', 10, 500, true, now() + interval '2 years')
on conflict (code) do nothing;

-- 5. Orders
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  order_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_email text default '',
  phone text not null,
  shipping_address text not null,
  order_note text default '',
  payment_method text not null default 'Cash on Delivery',
  payment_status text not null default 'Pending',
  payment_proof_url text default '',
  status text not null default 'Order Placed',
  courier text default '',
  tracking_number text default '',
  estimated_delivery timestamptz,
  promo_code text default '',
  subtotal numeric not null default 0,
  shipping_fee numeric not null default 85,
  discount numeric not null default 0,
  total numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Order Line Items
create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint not null,
  product_name text not null,
  variant text default '',
  unit_price numeric not null default 0,
  quantity integer not null default 1 check (quantity > 0),
  product_image text default ''
);

-- 7. Order Status History (for Order Tracking timeline)
create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  status text not null,
  note text default '',
  created_at timestamptz not null default now()
);

-- 8. Notifications
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  audience text not null default 'customer',
  title text not null,
  message text not null default '',
  link text default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 9. Contact Messages (from About / Contact page)
create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  contact_info text not null,
  message text not null,
  status text not null default 'New',
  created_at timestamptz not null default now()
);

-- 10. Store Settings (editable store story, shipping fee, contact info)
create table if not exists public.store_settings (
  id integer primary key default 1,
  store_name text not null default 'MiniLikha',
  tagline text not null default 'Handmade with heart',
  story text not null default 'Handmade crochet accessories, plushies, and custom gifts crafted slowly in Bacolod City.',
  owners text not null default 'MiniLikha Studio',
  started_year text not null default '2024',
  location text not null default 'Bacolod City, Negros Occidental',
  phones text[] not null default array['0917 123 4567', '0918 765 4321'],
  facebook text not null default 'MiniLikhaPH',
  instagram text not null default '@minilikha.ph',
  shipping_fee numeric not null default 85,
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

-- ============================================================================
-- Auto-create Profile Row on Supabase Auth Signup
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id, full_name, email, phone, street, barangay, city, province, postal_code, address_notes
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'street', ''),
    coalesce(new.raw_user_meta_data->>'barangay', ''),
    coalesce(new.raw_user_meta_data->>'city', 'Bacolod City'),
    coalesce(new.raw_user_meta_data->>'province', 'Negros Occidental'),
    coalesce(new.raw_user_meta_data->>'postal_code', '6100'),
    coalesce(new.raw_user_meta_data->>'address_notes', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.promo_codes enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.notifications enable row level security;
alter table public.contact_messages enable row level security;
alter table public.store_settings enable row level security;

-- Profiles: users can view/insert/update their own profile
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select using (auth.uid() = id);
drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id);

-- Cart items: users manage their own cart
drop policy if exists "Users manage own cart" on public.cart_items;
create policy "Users manage own cart" on public.cart_items for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Wishlist items: users manage their own wishlist
drop policy if exists "Users manage own wishlist" on public.wishlist_items;
create policy "Users manage own wishlist" on public.wishlist_items for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Promo codes: public read active promos, authenticated update usage
drop policy if exists "Public read active promos" on public.promo_codes;
create policy "Public read active promos" on public.promo_codes for select using (true);
drop policy if exists "Authenticated update promo usage" on public.promo_codes;
create policy "Authenticated update promo usage" on public.promo_codes for update using (auth.role() = 'authenticated');

-- Orders: public can look up by order_number for tracking; authenticated users can insert & update own orders
drop policy if exists "Read orders for tracking or owner" on public.orders;
create policy "Read orders for tracking or owner" on public.orders for select using (true);
drop policy if exists "Insert orders" on public.orders;
create policy "Insert orders" on public.orders for insert with check (auth.uid() = user_id or user_id is null);
drop policy if exists "Users cancel own orders" on public.orders;
create policy "Users cancel own orders" on public.orders for update using (auth.uid() = user_id);

-- Order items & status history: readable for order tracking, insertable on checkout
drop policy if exists "Read order items" on public.order_items;
create policy "Read order items" on public.order_items for select using (true);
drop policy if exists "Insert order items" on public.order_items;
create policy "Insert order items" on public.order_items for insert with check (true);

drop policy if exists "Read order history" on public.order_status_history;
create policy "Read order history" on public.order_status_history for select using (true);
drop policy if exists "Insert order history" on public.order_status_history;
create policy "Insert order history" on public.order_status_history for insert with check (true);

-- Notifications: users read/update own notifications; insert allowed
drop policy if exists "Users manage own notifications" on public.notifications;
create policy "Users manage own notifications" on public.notifications for select using (auth.uid() = user_id);
drop policy if exists "Insert notifications" on public.notifications;
create policy "Insert notifications" on public.notifications for insert with check (true);
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read" on public.notifications for update using (auth.uid() = user_id);

-- Contact messages: anyone can submit a contact message
drop policy if exists "Anyone can insert contact messages" on public.contact_messages;
create policy "Anyone can insert contact messages" on public.contact_messages for insert with check (true);

-- Store settings: public read
drop policy if exists "Public read store settings" on public.store_settings;
create policy "Public read store settings" on public.store_settings for select using (true);
