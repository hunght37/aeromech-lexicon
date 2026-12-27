-- AeroMech Lexicon — Add speech audio settings and atomic bulk card action RPC.
-- Zero-downtime additive migration: apply BEFORE deploying Phase 2B application code.

-- 1. Add additive audio settings columns with backward-compatible defaults
alter table public.settings
  add column if not exists auto_play_audio boolean not null default false,
  add column if not exists speech_rate double precision not null default 1 check (speech_rate in (0.8, 1, 1.2));

-- 2. Update restore_backup_tx preserving latest 25-column public.cards schema and SECURITY INVOKER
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

  insert into public.settings (
    user_id, daily_new_limit, daily_review_limit, accent, theme, default_study_mode,
    auto_play_audio, speech_rate
  )
  values (
    v_uid,
    (p_settings->>'dailyNewLimit')::integer,
    (p_settings->>'dailyReviewLimit')::integer,
    p_settings->>'accent',
    p_settings->>'theme',
    p_settings->>'defaultStudyMode',
    coalesce(nullif(p_settings->>'autoPlayAudio', '')::boolean, false),
    coalesce(nullif(p_settings->>'speechRate', '')::double precision, 1)
  )
  on conflict (user_id) do update set
    daily_new_limit = excluded.daily_new_limit,
    daily_review_limit = excluded.daily_review_limit,
    accent = excluded.accent,
    theme = excluded.theme,
    default_study_mode = excluded.default_study_mode,
    auto_play_audio = excluded.auto_play_audio,
    speech_rate = excluded.speech_rate;

  insert into public.app_meta (user_id, seeded) values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

-- 3. Create atomic bulk_cards_tx RPC (SECURITY INVOKER, zero dynamic SQL)
create or replace function public.bulk_cards_tx(
  p_action text,
  p_card_ids text[],
  p_card_type text default null,
  p_target_deck_id text default null,
  p_now bigint default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ids text[];
  v_now bigint;
  v_affected integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_card_ids is null
    or coalesce(array_ndims(p_card_ids), 0) <> 1
    or coalesce(array_length(p_card_ids, 1), 0) < 1
    or array_length(p_card_ids, 1) > 500
  then
    raise exception 'Invalid card IDs list' using errcode = '22P02';
  end if;

  select coalesce(array_agg(distinct trimmed_id), array[]::text[])
  into v_ids
  from (
    select btrim(raw_id) as trimmed_id
    from unnest(p_card_ids) as raw_id
  ) as norm
  where trimmed_id is not null
    and char_length(trimmed_id) between 1 and 120;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'Invalid card IDs list' using errcode = '22P02';
  end if;

  v_now := coalesce(p_now, floor(extract(epoch from clock_timestamp()) * 1000)::bigint);

  if p_action = 'setCardType' then
    if p_card_type is null or p_card_type not in ('basic', 'reverse', 'typed') then
      raise exception 'Invalid card type' using errcode = '22P02';
    end if;
    update public.cards
    set card_type = p_card_type,
        updated_at = v_now
    where user_id = v_uid
      and id = any(v_ids);
  elsif p_action = 'moveToDeck' then
    if p_target_deck_id is null
      or not exists (
        select 1
        from public.decks
        where id = p_target_deck_id
          and user_id = v_uid
      )
    then
      raise exception 'Target deck not found' using errcode = 'P0002';
    end if;
    update public.cards
    set deck_id = p_target_deck_id,
        updated_at = v_now
    where user_id = v_uid
      and id = any(v_ids);
  elsif p_action = 'suspend' then
    update public.cards
    set suspended = true,
        updated_at = v_now
    where user_id = v_uid
      and id = any(v_ids);
  elsif p_action = 'unsuspend' then
    update public.cards
    set suspended = false,
        updated_at = v_now
    where user_id = v_uid
      and id = any(v_ids);
  elsif p_action = 'resetSrs' then
    update public.cards
    set state = 'new',
        ease_factor = 2.5,
        interval_days = 0,
        reps = 0,
        lapses = 0,
        step_index = 0,
        due_at = v_now,
        last_reviewed_at = null,
        updated_at = v_now
    where user_id = v_uid
      and id = any(v_ids);
  elsif p_action = 'delete' then
    delete from public.cards
    where user_id = v_uid
      and id = any(v_ids);
  else
    raise exception 'Invalid bulk action' using errcode = '22P02';
  end if;

  get diagnostics v_affected = row_count;
  return v_affected;
end;
$$;

revoke execute on function
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.bulk_cards_tx(text, text[], text, text, bigint)
from public, anon;

grant execute on function
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.bulk_cards_tx(text, text[], text, text, bigint)
to authenticated;
