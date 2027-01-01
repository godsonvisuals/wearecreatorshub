-- Phase 2 final correction: DB-level validation gaps found in QC (staging only).
-- Compact deploys skipped these CHECKs; unique username index already exists.
alter table public.profiles drop constraint if exists profiles_username_ck;
alter table public.profiles add constraint profiles_username_ck check (username is null or (
  username ~ '^[a-z0-9][a-z0-9_]{2,29}$'
  and username not in ('admin','api','app','creators','discuss','earnings','enquiries','feedback','home','login','logout','privacy','publish','register','safestart','settings','signin','support','terms','wearecreators','wearecreatorshub'))) not valid;
alter table public.profiles validate constraint profiles_username_ck;
alter table public.profiles drop constraint if exists profiles_theme_ck;
alter table public.profiles add constraint profiles_theme_ck check (
  (theme is null or theme in ('minimal','cinematic','creative','premium','gallery','professional'))
  and (theme_mode is null or theme_mode in ('light','dark'))
  and (theme_font is null or theme_font in ('modern','editorial','classic','bold','mono'))
  and (theme_layout is null or theme_layout in ('grid','large','list'))
  and (theme_sections is null or theme_sections in ('work-about','about-work'))
  and (theme_accent is null or theme_accent ~ '^#[0-9a-fA-F]{6}$')) not valid;
alter table public.profiles validate constraint profiles_theme_ck;
alter table public.profiles drop constraint if exists profiles_portfolio_ck;
alter table public.profiles add constraint profiles_portfolio_ck check (
  (portfolio_draft is null or jsonb_typeof(portfolio_draft)='object')
  and (portfolio_published is null or jsonb_typeof(portfolio_published)='object')) not valid;
alter table public.profiles validate constraint profiles_portfolio_ck;
