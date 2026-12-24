-- AeroMech Lexicon — Drop formula, example, notes card columns and remove 'cloze' study mode.
-- Safe zero-downtime migration: deploy application code first (READY), then apply this migration.

-- 1. Drop unused card columns (metadata-only in Postgres; no index/FK/table-level CHECK references them)
alter table public.cards
  drop column if exists formula,
  drop column if exists example,
  drop column if exists notes;

-- 2. Coerce any existing 'cloze' default_study_mode rows before tightening the CHECK constraint
update public.settings
set default_study_mode = 'standard'
where default_study_mode = 'cloze';

-- 3. Dynamically drop existing CHECK constraint(s) on public.settings.default_study_mode and add strict CHECK
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.settings'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%default_study_mode%'
  loop
    execute format('alter table public.settings drop constraint %I', r.conname);
  end loop;
end;
$$;

alter table public.settings
  add constraint settings_default_study_mode_check
  check (default_study_mode in ('standard', 'reverse'));

-- 4. Update all 4 RPCs that read/write public.cards (preserve SECURITY INVOKER & search_path = '')
create or replace function public.ensure_seeded_tx(p_decks jsonb, p_cards jsonb)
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
  select d->>'id', v_uid, d->>'name', coalesce(d->>'description', ''), (d->>'createdAt')::bigint, (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi, definition_en,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'collocations', ''), coalesce(c->>'synonyms', ''), coalesce(c->>'antonyms', ''),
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
    (c->>'createdAt')::bigint, (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  return true;
end;
$$;

create or replace function public.commit_import_tx(p_new_deck jsonb, p_target_deck_id text, p_to_insert jsonb, p_to_update jsonb)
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
      v_deck_id, v_uid, p_new_deck->>'name',
      coalesce(p_new_deck->>'description', ''),
      (p_new_deck->>'createdAt')::bigint, (p_new_deck->>'updatedAt')::bigint
    );
  else
    select id into v_deck_id from public.decks where id = p_target_deck_id and user_id = v_uid;
    if v_deck_id is null then
      raise exception 'Target deck not found' using errcode = 'P0002';
    end if;
  end if;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi, definition_en,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, v_deck_id,
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'collocations', ''), coalesce(c->>'synonyms', ''), coalesce(c->>'antonyms', ''),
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
    (c->>'createdAt')::bigint, (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_to_insert, '[]'::jsonb)) as c;

  update public.cards as target
  set
    card_type = coalesce(nullif(u->>'cardType', ''), target.card_type),
    term = u->>'term', norm_term = u->>'normTerm',
    ipa = coalesce(u->>'ipa', ''), pos = coalesce(u->>'pos', ''),
    meaning_vi = u->>'meaningVi', definition_en = coalesce(u->>'definitionEn', ''),
    collocations = coalesce(u->>'collocations', ''), synonyms = coalesce(u->>'synonyms', ''),
    antonyms = coalesce(u->>'antonyms', ''),
    tags = coalesce(u->'tags', '[]'::jsonb), updated_at = (u->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_to_update, '[]'::jsonb)) as u
  where target.id = u->>'id' and target.user_id = v_uid;

  return v_deck_id;
end;
$$;

create or replace function public.restore_backup_tx(p_decks jsonb, p_cards jsonb, p_logs jsonb, p_settings jsonb)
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
  select d->>'id', v_uid, d->>'name', coalesce(d->>'description', ''), (d->>'createdAt')::bigint, (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi, definition_en,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'collocations', ''), coalesce(c->>'synonyms', ''), coalesce(c->>'antonyms', ''),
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
    (c->>'createdAt')::bigint, (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  insert into public.review_logs (
    id, user_id, card_id, deck_id, rating, reviewed_at, day_key,
    prev_state, prev_ease_factor, prev_interval_days, prev_reps, prev_lapses,
    prev_step_index, prev_due_at, prev_last_reviewed_at, prev_updated_at,
    new_state, new_interval_days
  )
  select
    l->>'id', v_uid, l->>'cardId', l->>'deckId',
    (l->>'rating')::smallint, (l->>'reviewedAt')::bigint, l->>'dayKey',
    l->>'prevState',
    (l->'prevSnapshot'->>'easeFactor')::double precision,
    (l->'prevSnapshot'->>'intervalDays')::integer,
    (l->'prevSnapshot'->>'reps')::integer,
    (l->'prevSnapshot'->>'lapses')::integer,
    (l->'prevSnapshot'->>'stepIndex')::integer,
    (l->'prevSnapshot'->>'dueAt')::bigint,
    nullif(l->'prevSnapshot'->>'lastReviewedAt', '')::bigint,
    (l->'prevSnapshot'->>'updatedAt')::bigint,
    l->>'newState', (l->>'newIntervalDays')::integer
  from jsonb_array_elements(coalesce(p_logs, '[]'::jsonb)) as l;

  insert into public.settings (user_id, daily_new_limit, daily_review_limit, accent, theme, default_study_mode)
  values (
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

  insert into public.app_meta (user_id, seeded) values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

create or replace function public.reset_seed_tx(p_decks jsonb, p_cards jsonb)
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
  select d->>'id', v_uid, d->>'name', coalesce(d->>'description', ''), (d->>'createdAt')::bigint, (d->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi, definition_en,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
    coalesce(c->>'definitionEn', ''),
    coalesce(c->>'collocations', ''), coalesce(c->>'synonyms', ''), coalesce(c->>'antonyms', ''),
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
    (c->>'createdAt')::bigint, (c->>'updatedAt')::bigint
  from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  insert into public.app_meta (user_id, seeded) values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

revoke execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb)
from public, anon;

grant execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb)
to authenticated;
