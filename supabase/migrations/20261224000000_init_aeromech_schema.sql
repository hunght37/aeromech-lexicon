-- AeroMech Lexicon — Initial Supabase Postgres schema, RLS policies, and atomic SECURITY INVOKER RPCs

-- 1. Tables
create table if not exists public.app_meta (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  seeded boolean not null default false
);

create table if not exists public.decks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 500),
  created_at bigint not null,
  updated_at bigint not null
);

create table if not exists public.cards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  deck_id text not null references public.decks(id) on delete cascade,
  term text not null check (char_length(term) between 1 and 2000),
  norm_term text not null,
  ipa text not null default '' check (char_length(ipa) <= 2000),
  pos text not null default '' check (char_length(pos) <= 2000),
  meaning_vi text not null check (char_length(meaning_vi) between 1 and 2000),
  definition_en text not null default '' check (char_length(definition_en) <= 2000),
  formula text not null default '' check (char_length(formula) <= 2000),
  example text not null default '' check (char_length(example) <= 2000),
  collocations text not null default '' check (char_length(collocations) <= 2000),
  synonyms text not null default '' check (char_length(synonyms) <= 2000),
  antonyms text not null default '' check (char_length(antonyms) <= 2000),
  notes text not null default '' check (char_length(notes) <= 2000),
  tags jsonb not null default '[]'::jsonb,
  suspended boolean not null default false,
  state text not null default 'new' check (state in ('new', 'learning', 'review', 'relearning')),
  ease_factor double precision not null default 2.5 check (ease_factor >= 1.3),
  interval_days integer not null default 0 check (interval_days >= 0 and interval_days <= 3650),
  reps integer not null default 0 check (reps >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  step_index integer not null default 0 check (step_index >= 0),
  due_at bigint not null,
  last_reviewed_at bigint,
  created_at bigint not null,
  updated_at bigint not null
);

create table if not exists public.review_logs (
  seq bigint generated always as identity unique,
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  card_id text not null references public.cards(id) on delete cascade,
  deck_id text not null references public.decks(id) on delete cascade,
  rating smallint not null check (rating between 1 and 4),
  reviewed_at bigint not null,
  day_key text not null,
  prev_state text not null check (prev_state in ('new', 'learning', 'review', 'relearning')),
  prev_ease_factor double precision not null check (prev_ease_factor >= 1.3),
  prev_interval_days integer not null check (prev_interval_days >= 0 and prev_interval_days <= 3650),
  prev_reps integer not null check (prev_reps >= 0),
  prev_lapses integer not null check (prev_lapses >= 0),
  prev_step_index integer not null check (prev_step_index >= 0),
  prev_due_at bigint not null,
  prev_last_reviewed_at bigint,
  prev_updated_at bigint not null,
  new_state text not null check (new_state in ('new', 'learning', 'review', 'relearning')),
  new_interval_days integer not null check (new_interval_days >= 0 and new_interval_days <= 3650)
);

create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  daily_new_limit integer not null default 20 check (daily_new_limit between 1 and 500),
  daily_review_limit integer not null default 200 check (daily_review_limit between 1 and 2000),
  accent text not null default 'en-GB' check (accent in ('en-GB', 'en-US')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  default_study_mode text not null default 'standard' check (default_study_mode in ('standard', 'reverse', 'cloze'))
);

-- 2. Indexes
create index if not exists idx_decks_user on public.decks (user_id);
create index if not exists idx_cards_user_deck on public.cards (user_id, deck_id);
create index if not exists idx_cards_user_norm_term on public.cards (user_id, deck_id, norm_term);
create index if not exists idx_cards_user_due on public.cards (user_id, state, due_at);
create index if not exists idx_cards_deck_fk on public.cards (deck_id);
create index if not exists idx_logs_user_day on public.review_logs (user_id, day_key);
create index if not exists idx_logs_user_card_seq on public.review_logs (user_id, card_id, seq desc);
create index if not exists idx_logs_deck_fk on public.review_logs (deck_id);
create index if not exists idx_logs_card_fk on public.review_logs (card_id);

-- 3. Row Level Security & explicit grants
alter table public.app_meta enable row level security;
alter table public.decks enable row level security;
alter table public.cards enable row level security;
alter table public.review_logs enable row level security;
alter table public.settings enable row level security;

revoke all on table public.app_meta, public.decks, public.cards, public.review_logs, public.settings from public, anon;
grant select, insert, update, delete on table public.app_meta, public.decks, public.cards, public.review_logs, public.settings to authenticated;

-- app_meta policies
drop policy if exists "app_meta_select_own" on public.app_meta;
create policy "app_meta_select_own" on public.app_meta for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "app_meta_insert_own" on public.app_meta;
create policy "app_meta_insert_own" on public.app_meta for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "app_meta_update_own" on public.app_meta;
create policy "app_meta_update_own" on public.app_meta for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "app_meta_delete_own" on public.app_meta;
create policy "app_meta_delete_own" on public.app_meta for delete to authenticated using ((select auth.uid()) = user_id);

-- decks policies
drop policy if exists "decks_select_own" on public.decks;
create policy "decks_select_own" on public.decks for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "decks_insert_own" on public.decks;
create policy "decks_insert_own" on public.decks for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "decks_update_own" on public.decks;
create policy "decks_update_own" on public.decks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "decks_delete_own" on public.decks;
create policy "decks_delete_own" on public.decks for delete to authenticated using ((select auth.uid()) = user_id);

-- cards policies
drop policy if exists "cards_select_own" on public.cards;
create policy "cards_select_own" on public.cards for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "cards_insert_own" on public.cards;
create policy "cards_insert_own" on public.cards for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decks d
      where d.id = cards.deck_id and d.user_id = (select auth.uid())
    )
  );
drop policy if exists "cards_update_own" on public.cards;
create policy "cards_update_own" on public.cards for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decks d
      where d.id = cards.deck_id and d.user_id = (select auth.uid())
    )
  );
drop policy if exists "cards_delete_own" on public.cards;
create policy "cards_delete_own" on public.cards for delete to authenticated using ((select auth.uid()) = user_id);

-- review_logs policies
drop policy if exists "review_logs_select_own" on public.review_logs;
create policy "review_logs_select_own" on public.review_logs for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "review_logs_insert_own" on public.review_logs;
create policy "review_logs_insert_own" on public.review_logs for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.cards c
      where c.id = review_logs.card_id and c.deck_id = review_logs.deck_id and c.user_id = (select auth.uid())
    )
  );
drop policy if exists "review_logs_update_own" on public.review_logs;
create policy "review_logs_update_own" on public.review_logs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "review_logs_delete_own" on public.review_logs;
create policy "review_logs_delete_own" on public.review_logs for delete to authenticated using ((select auth.uid()) = user_id);

-- settings policies
drop policy if exists "settings_select_own" on public.settings;
create policy "settings_select_own" on public.settings for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "settings_insert_own" on public.settings;
create policy "settings_insert_own" on public.settings for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "settings_update_own" on public.settings;
create policy "settings_update_own" on public.settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "settings_delete_own" on public.settings;
create policy "settings_delete_own" on public.settings for delete to authenticated using ((select auth.uid()) = user_id);

-- 4. Atomic SECURITY INVOKER RPC functions (strictly RLS-bound, search_path = '')
create or replace function public.ensure_seeded_tx(
  p_decks jsonb,
  p_cards jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inserted uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  insert into public.app_meta (user_id, seeded)
  values (v_uid, true)
  on conflict (user_id) do nothing
  returning user_id into v_inserted;

  if v_inserted is null then
    return false;
  end if;

  insert into public.settings (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  insert into public.decks (id, user_id, name, description, created_at, updated_at)
  select
    d->>'id',
    v_uid,
    d->>'name',
    coalesce(d->>'description', ''),
    (d->>'createdAt')::bigint,
    (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, term, norm_term, ipa, pos, meaning_vi, definition_en,
    formula, example, collocations, synonyms, antonyms, notes, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id',
    v_uid,
    c->>'deckId',
    c->>'term',
    c->>'normTerm',
    coalesce(c->>'ipa', ''),
    coalesce(c->>'pos', ''),
    c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'formula', ''),
    coalesce(c->>'example', ''),
    coalesce(c->>'collocations', ''),
    coalesce(c->>'synonyms', ''),
    coalesce(c->>'antonyms', ''),
    coalesce(c->>'notes', ''),
    coalesce(c->'tags', '[]'::jsonb),
    coalesce((c->>'suspended')::boolean, false),
    coalesce(c->'srs'->>'state', 'new'),
    coalesce((c->'srs'->>'easeFactor')::double precision, 2.5),
    coalesce((c->'srs'->>'intervalDays')::integer, 0),
    coalesce((c->'srs'->>'reps')::integer, 0),
    coalesce((c->'srs'->>'lapses')::integer, 0),
    coalesce((c->'srs'->>'stepIndex')::integer, 0),
    (c->'srs'->>'dueAt')::bigint,
    nullif(c->'srs'->>'lastReviewedAt', '')::bigint,
    (c->>'createdAt')::bigint,
    (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  return true;
end;
$$;

create or replace function public.apply_review_tx(
  p_card_id text,
  p_next_srs jsonb,
  p_updated_at bigint,
  p_log jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.cards
  set
    state = p_next_srs->>'state',
    ease_factor = (p_next_srs->>'easeFactor')::double precision,
    interval_days = (p_next_srs->>'intervalDays')::integer,
    reps = (p_next_srs->>'reps')::integer,
    lapses = (p_next_srs->>'lapses')::integer,
    step_index = (p_next_srs->>'stepIndex')::integer,
    due_at = (p_next_srs->>'dueAt')::bigint,
    last_reviewed_at = nullif(p_next_srs->>'lastReviewedAt', '')::bigint,
    updated_at = p_updated_at
  where id = p_card_id and user_id = v_uid;

  if not found then
    raise exception 'Card not found' using errcode = 'P0002';
  end if;

  insert into public.review_logs (
    id, user_id, card_id, deck_id, rating, reviewed_at, day_key,
    prev_state, prev_ease_factor, prev_interval_days, prev_reps, prev_lapses,
    prev_step_index, prev_due_at, prev_last_reviewed_at, prev_updated_at,
    new_state, new_interval_days
  ) values (
    p_log->>'id',
    v_uid,
    p_log->>'cardId',
    p_log->>'deckId',
    (p_log->>'rating')::smallint,
    (p_log->>'reviewedAt')::bigint,
    p_log->>'dayKey',
    p_log->>'prevState',
    (p_log->'prevSnapshot'->>'easeFactor')::double precision,
    (p_log->'prevSnapshot'->>'intervalDays')::integer,
    (p_log->'prevSnapshot'->>'reps')::integer,
    (p_log->'prevSnapshot'->>'lapses')::integer,
    (p_log->'prevSnapshot'->>'stepIndex')::integer,
    (p_log->'prevSnapshot'->>'dueAt')::bigint,
    nullif(p_log->'prevSnapshot'->>'lastReviewedAt', '')::bigint,
    (p_log->'prevSnapshot'->>'updatedAt')::bigint,
    p_log->>'newState',
    (p_log->>'newIntervalDays')::integer
  );
end;
$$;

create or replace function public.undo_latest_review_tx(
  p_log_id text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_log public.review_logs%rowtype;
  v_card public.cards%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_log_id is not null and char_length(trim(p_log_id)) > 0 then
    select rl.* into v_log
    from public.review_logs rl
    join public.cards c on c.id = rl.card_id and c.user_id = v_uid
    where rl.id = p_log_id
      and rl.user_id = v_uid
      and c.last_reviewed_at = rl.reviewed_at
      and rl.seq = (
        select r2.seq from public.review_logs r2
        where r2.card_id = rl.card_id and r2.user_id = v_uid
        order by r2.seq desc
        limit 1
      )
    limit 1;
  else
    select rl.* into v_log
    from public.review_logs rl
    join public.cards c on c.id = rl.card_id and c.user_id = v_uid
    where rl.user_id = v_uid
      and c.last_reviewed_at = rl.reviewed_at
      and rl.seq = (
        select r2.seq from public.review_logs r2
        where r2.card_id = rl.card_id and r2.user_id = v_uid
        order by r2.seq desc
        limit 1
      )
    order by rl.seq desc
    limit 1;
  end if;

  if v_log.id is null then
    return null;
  end if;

  update public.cards
  set
    state = v_log.prev_state,
    ease_factor = v_log.prev_ease_factor,
    interval_days = v_log.prev_interval_days,
    reps = v_log.prev_reps,
    lapses = v_log.prev_lapses,
    step_index = v_log.prev_step_index,
    due_at = v_log.prev_due_at,
    last_reviewed_at = v_log.prev_last_reviewed_at,
    updated_at = v_log.prev_updated_at
  where id = v_log.card_id and user_id = v_uid
  returning * into v_card;

  delete from public.review_logs where id = v_log.id and user_id = v_uid;

  return jsonb_build_object(
    'undoneLogId', v_log.id,
    'card', to_jsonb(v_card)
  );
end;
$$;

create or replace function public.commit_import_tx(
  p_new_deck jsonb,
  p_target_deck_id text,
  p_to_insert jsonb,
  p_to_update jsonb
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_deck_id text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_new_deck is not null then
    v_deck_id := p_new_deck->>'id';
    insert into public.decks (id, user_id, name, description, created_at, updated_at)
    values (
      v_deck_id,
      v_uid,
      p_new_deck->>'name',
      coalesce(p_new_deck->>'description', ''),
      (p_new_deck->>'createdAt')::bigint,
      (p_new_deck->>'updatedAt')::bigint
    );
  else
    select id into v_deck_id
    from public.decks
    where id = p_target_deck_id and user_id = v_uid;
    if v_deck_id is null then
      raise exception 'Target deck not found' using errcode = 'P0002';
    end if;
  end if;

  insert into public.cards (
    id, user_id, deck_id, term, norm_term, ipa, pos, meaning_vi, definition_en,
    formula, example, collocations, synonyms, antonyms, notes, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id',
    v_uid,
    v_deck_id,
    c->>'term',
    c->>'normTerm',
    coalesce(c->>'ipa', ''),
    coalesce(c->>'pos', ''),
    c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'formula', ''),
    coalesce(c->>'example', ''),
    coalesce(c->>'collocations', ''),
    coalesce(c->>'synonyms', ''),
    coalesce(c->>'antonyms', ''),
    coalesce(c->>'notes', ''),
    coalesce(c->'tags', '[]'::jsonb),
    coalesce((c->>'suspended')::boolean, false),
    coalesce(c->'srs'->>'state', 'new'),
    coalesce((c->'srs'->>'easeFactor')::double precision, 2.5),
    coalesce((c->'srs'->>'intervalDays')::integer, 0),
    coalesce((c->'srs'->>'reps')::integer, 0),
    coalesce((c->'srs'->>'lapses')::integer, 0),
    coalesce((c->'srs'->>'stepIndex')::integer, 0),
    (c->'srs'->>'dueAt')::bigint,
    nullif(c->'srs'->>'lastReviewedAt', '')::bigint,
    (c->>'createdAt')::bigint,
    (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_to_insert, '[]'::jsonb)) as c;

  update public.cards as target
  set
    term = u->>'term',
    norm_term = u->>'normTerm',
    ipa = coalesce(u->>'ipa', ''),
    pos = coalesce(u->>'pos', ''),
    meaning_vi = u->>'meaningVi',
    definition_en = coalesce(u->>'definitionEn', ''),
    formula = coalesce(u->>'formula', ''),
    example = coalesce(u->>'example', ''),
    collocations = coalesce(u->>'collocations', ''),
    synonyms = coalesce(u->>'synonyms', ''),
    antonyms = coalesce(u->>'antonyms', ''),
    notes = coalesce(u->>'notes', ''),
    tags = coalesce(u->'tags', '[]'::jsonb),
    updated_at = (u->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_to_update, '[]'::jsonb)) as u
  where target.id = u->>'id' and target.user_id = v_uid;

  return v_deck_id;
end;
$$;

create or replace function public.restore_backup_tx(
  p_decks jsonb,
  p_cards jsonb,
  p_logs jsonb,
  p_settings jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.review_logs where user_id = v_uid;
  delete from public.cards where user_id = v_uid;
  delete from public.decks where user_id = v_uid;

  insert into public.decks (id, user_id, name, description, created_at, updated_at)
  select
    d->>'id',
    v_uid,
    d->>'name',
    coalesce(d->>'description', ''),
    (d->>'createdAt')::bigint,
    (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, term, norm_term, ipa, pos, meaning_vi, definition_en,
    formula, example, collocations, synonyms, antonyms, notes, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id',
    v_uid,
    c->>'deckId',
    c->>'term',
    c->>'normTerm',
    coalesce(c->>'ipa', ''),
    coalesce(c->>'pos', ''),
    c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'formula', ''),
    coalesce(c->>'example', ''),
    coalesce(c->>'collocations', ''),
    coalesce(c->>'synonyms', ''),
    coalesce(c->>'antonyms', ''),
    coalesce(c->>'notes', ''),
    coalesce(c->'tags', '[]'::jsonb),
    coalesce((c->>'suspended')::boolean, false),
    coalesce(c->'srs'->>'state', 'new'),
    coalesce((c->'srs'->>'easeFactor')::double precision, 2.5),
    coalesce((c->'srs'->>'intervalDays')::integer, 0),
    coalesce((c->'srs'->>'reps')::integer, 0),
    coalesce((c->'srs'->>'lapses')::integer, 0),
    coalesce((c->'srs'->>'stepIndex')::integer, 0),
    (c->'srs'->>'dueAt')::bigint,
    nullif(c->'srs'->>'lastReviewedAt', '')::bigint,
    (c->>'createdAt')::bigint,
    (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  insert into public.review_logs (
    id, user_id, card_id, deck_id, rating, reviewed_at, day_key,
    prev_state, prev_ease_factor, prev_interval_days, prev_reps, prev_lapses,
    prev_step_index, prev_due_at, prev_last_reviewed_at, prev_updated_at,
    new_state, new_interval_days
  )
  select
    l->>'id',
    v_uid,
    l->>'cardId',
    l->>'deckId',
    (l->>'rating')::smallint,
    (l->>'reviewedAt')::bigint,
    l->>'dayKey',
    l->>'prevState',
    (l->'prevSnapshot'->>'easeFactor')::double precision,
    (l->'prevSnapshot'->>'intervalDays')::integer,
    (l->'prevSnapshot'->>'reps')::integer,
    (l->'prevSnapshot'->>'lapses')::integer,
    (l->'prevSnapshot'->>'stepIndex')::integer,
    (l->'prevSnapshot'->>'dueAt')::bigint,
    nullif(l->'prevSnapshot'->>'lastReviewedAt', '')::bigint,
    (l->'prevSnapshot'->>'updatedAt')::bigint,
    l->>'newState',
    (l->>'newIntervalDays')::integer
  from jsonb_array_elements(coalesce(p_logs, '[]'::jsonb)) as l;

  insert into public.settings (
    user_id, daily_new_limit, daily_review_limit, accent, theme, default_study_mode
  ) values (
    v_uid,
    (p_settings->>'dailyNewLimit')::integer,
    (p_settings->>'dailyReviewLimit')::integer,
    p_settings->>'accent',
    p_settings->>'theme',
    p_settings->>'defaultStudyMode'
  )
  on conflict (user_id) do update set
    daily_new_limit = excluded.daily_new_limit,
    daily_review_limit = excluded.daily_review_limit,
    accent = excluded.accent,
    theme = excluded.theme,
    default_study_mode = excluded.default_study_mode;

  insert into public.app_meta (user_id, seeded)
  values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

create or replace function public.reset_seed_tx(
  p_decks jsonb,
  p_cards jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.review_logs where user_id = v_uid;
  delete from public.cards where user_id = v_uid;
  delete from public.decks where user_id = v_uid;

  insert into public.decks (id, user_id, name, description, created_at, updated_at)
  select
    d->>'id',
    v_uid,
    d->>'name',
    coalesce(d->>'description', ''),
    (d->>'createdAt')::bigint,
    (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, term, norm_term, ipa, pos, meaning_vi, definition_en,
    formula, example, collocations, synonyms, antonyms, notes, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id',
    v_uid,
    c->>'deckId',
    c->>'term',
    c->>'normTerm',
    coalesce(c->>'ipa', ''),
    coalesce(c->>'pos', ''),
    c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'formula', ''),
    coalesce(c->>'example', ''),
    coalesce(c->>'collocations', ''),
    coalesce(c->>'synonyms', ''),
    coalesce(c->>'antonyms', ''),
    coalesce(c->>'notes', ''),
    coalesce(c->'tags', '[]'::jsonb),
    coalesce((c->>'suspended')::boolean, false),
    coalesce(c->'srs'->>'state', 'new'),
    coalesce((c->'srs'->>'easeFactor')::double precision, 2.5),
    coalesce((c->'srs'->>'intervalDays')::integer, 0),
    coalesce((c->'srs'->>'reps')::integer, 0),
    coalesce((c->'srs'->>'lapses')::integer, 0),
    coalesce((c->'srs'->>'stepIndex')::integer, 0),
    (c->'srs'->>'dueAt')::bigint,
    nullif(c->'srs'->>'lastReviewedAt', '')::bigint,
    (c->>'createdAt')::bigint,
    (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  insert into public.app_meta (user_id, seeded)
  values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

revoke execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.apply_review_tx(text, jsonb, bigint, jsonb),
  public.undo_latest_review_tx(text),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb)
from public, anon;

grant execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.apply_review_tx(text, jsonb, bigint, jsonb),
  public.undo_latest_review_tx(text),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb)
to authenticated;
