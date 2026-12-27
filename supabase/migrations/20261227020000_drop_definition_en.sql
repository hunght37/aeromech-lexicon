-- TechLex — Drop definition_en column from public.cards and update all 5 card-writing RPCs to 24 columns.
-- Zero-downtime migration: deploy application code without definitionEn/definition_en FIRST (wait for READY),
-- then apply this migration.

-- 1. Drop unused definition_en column (metadata-only; only has column-level CHECK, no index/FK references)
alter table public.cards
  drop column if exists definition_en;

-- 2. Replace all 5 RPCs using the current 24-column public.cards schema (SECURITY INVOKER, search_path = '')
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
  from pg_catalog.jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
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
  from pg_catalog.jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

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
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, v_deck_id,
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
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
  from pg_catalog.jsonb_array_elements(coalesce(p_to_insert, '[]'::jsonb)) as c;

  update public.cards as target
  set
    card_type = coalesce(nullif(u->>'cardType', ''), target.card_type),
    term = u->>'term', norm_term = u->>'normTerm',
    ipa = coalesce(u->>'ipa', ''), pos = coalesce(u->>'pos', ''),
    meaning_vi = u->>'meaningVi',
    collocations = coalesce(u->>'collocations', ''), synonyms = coalesce(u->>'synonyms', ''),
    antonyms = coalesce(u->>'antonyms', ''),
    tags = coalesce(u->'tags', '[]'::jsonb), updated_at = (u->>'updatedAt')::bigint
  from pg_catalog.jsonb_array_elements(coalesce(p_to_update, '[]'::jsonb)) as u
  where target.id = u->>'id' and target.user_id = v_uid;

  return v_deck_id;
end;
$$;

-- Preserves auto_play_audio and speech_rate from 20261227000000_add_speech_and_bulk_rpc.sql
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
  from pg_catalog.jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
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
  from pg_catalog.jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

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
  from pg_catalog.jsonb_array_elements(coalesce(p_logs, '[]'::jsonb)) as l;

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
  from pg_catalog.jsonb_array_elements(coalesce(p_decks, '[]'::jsonb)) as d;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  )
  select
    c->>'id', v_uid, c->>'deckId',
    coalesce(nullif(c->>'cardType', ''), 'basic'),
    c->>'term', c->>'normTerm',
    coalesce(c->>'ipa', ''), coalesce(c->>'pos', ''), c->>'meaningVi',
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
  from pg_catalog.jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) as c;

  insert into public.app_meta (user_id, seeded) values (v_uid, true)
  on conflict (user_id) do update set seeded = true;
end;
$$;

create or replace function public.create_card_with_variants_tx(
  p_primary_card jsonb,
  p_sibling_cards jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_primary_id text;
  v_deck_id text;
  v_primary_type text;
  v_term text;
  v_norm_term text;
  v_ipa text := '';
  v_pos text := '';
  v_meaning_vi text;
  v_collocations text := '';
  v_synonyms text := '';
  v_antonyms text := '';
  v_tags jsonb := '[]'::jsonb;
  v_suspended boolean := false;
  v_created_at bigint;
  v_updated_at bigint;
  v_due_at bigint;
  v_sib_rec record;
  v_sib jsonb;
  v_sib_id text;
  v_sib_type text;
  v_seen_sib_ids text[] := array[]::text[];
  v_seen_sib_types text[] := array[]::text[];
  v_existing_types text[] := array[]::text[];
  v_skipped_types text[] := array[]::text[];
  v_row public.cards%rowtype;
  v_primary_row jsonb;
  v_created_rows jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if pg_catalog.jsonb_typeof(p_primary_card) is distinct from 'object' then
    raise exception 'Invalid primary card payload' using errcode = '22P02';
  end if;

  if pg_catalog.jsonb_typeof(p_primary_card->'id') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_primary_card->'deckId') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_primary_card->'cardType') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_primary_card->'term') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_primary_card->'meaningVi') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_primary_card->'normTerm') is distinct from 'string'
  then
    raise exception 'Missing or invalid required primary card fields' using errcode = '22P02';
  end if;

  v_primary_id := nullif(pg_catalog.btrim(p_primary_card->>'id'), '');
  v_deck_id := nullif(pg_catalog.btrim(p_primary_card->>'deckId'), '');
  v_primary_type := p_primary_card->>'cardType';
  v_term := p_primary_card->>'term';
  v_meaning_vi := p_primary_card->>'meaningVi';
  v_norm_term := p_primary_card->>'normTerm';

  if v_primary_id is null or char_length(v_primary_id) > 120 then
    raise exception 'Invalid primary card id' using errcode = '22P02';
  end if;
  if v_deck_id is null or char_length(v_deck_id) > 120 then
    raise exception 'Invalid target deck id' using errcode = '22P02';
  end if;
  if v_primary_type not in ('basic', 'reverse', 'typed') then
    raise exception 'Invalid primary card type' using errcode = '22P02';
  end if;
  if char_length(pg_catalog.btrim(v_term)) = 0 or char_length(v_term) > 2000 then
    raise exception 'Invalid card term' using errcode = '22P02';
  end if;
  if char_length(pg_catalog.btrim(v_meaning_vi)) = 0 or char_length(v_meaning_vi) > 2000 then
    raise exception 'Invalid card meaning' using errcode = '22P02';
  end if;
  if char_length(pg_catalog.btrim(v_norm_term)) = 0 or char_length(v_norm_term) > 2000 then
    raise exception 'Invalid normalized term' using errcode = '22P02';
  end if;

  if p_primary_card ? 'ipa' and pg_catalog.jsonb_typeof(p_primary_card->'ipa') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'ipa') is distinct from 'string' or char_length(p_primary_card->>'ipa') > 2000 then
      raise exception 'Invalid card ipa' using errcode = '22P02';
    end if;
    v_ipa := p_primary_card->>'ipa';
  end if;
  if p_primary_card ? 'pos' and pg_catalog.jsonb_typeof(p_primary_card->'pos') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'pos') is distinct from 'string' or char_length(p_primary_card->>'pos') > 2000 then
      raise exception 'Invalid card pos' using errcode = '22P02';
    end if;
    v_pos := p_primary_card->>'pos';
  end if;
  if p_primary_card ? 'collocations' and pg_catalog.jsonb_typeof(p_primary_card->'collocations') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'collocations') is distinct from 'string' or char_length(p_primary_card->>'collocations') > 2000 then
      raise exception 'Invalid card collocations' using errcode = '22P02';
    end if;
    v_collocations := p_primary_card->>'collocations';
  end if;
  if p_primary_card ? 'synonyms' and pg_catalog.jsonb_typeof(p_primary_card->'synonyms') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'synonyms') is distinct from 'string' or char_length(p_primary_card->>'synonyms') > 2000 then
      raise exception 'Invalid card synonyms' using errcode = '22P02';
    end if;
    v_synonyms := p_primary_card->>'synonyms';
  end if;
  if p_primary_card ? 'antonyms' and pg_catalog.jsonb_typeof(p_primary_card->'antonyms') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'antonyms') is distinct from 'string' or char_length(p_primary_card->>'antonyms') > 2000 then
      raise exception 'Invalid card antonyms' using errcode = '22P02';
    end if;
    v_antonyms := p_primary_card->>'antonyms';
  end if;

  if p_primary_card ? 'tags' and pg_catalog.jsonb_typeof(p_primary_card->'tags') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'tags') is distinct from 'array' then
      raise exception 'Invalid card tags' using errcode = '22P02';
    end if;
    if pg_catalog.jsonb_array_length(p_primary_card->'tags') > 20
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_primary_card->'tags') as tag(elem)
        where pg_catalog.jsonb_typeof(tag.elem) is distinct from 'string'
          or char_length(tag.elem #>> '{}') > 60
      )
    then
      raise exception 'Invalid card tags' using errcode = '22P02';
    end if;
    v_tags := p_primary_card->'tags';
  end if;

  if p_primary_card ? 'suspended' and pg_catalog.jsonb_typeof(p_primary_card->'suspended') is distinct from 'null' then
    if pg_catalog.jsonb_typeof(p_primary_card->'suspended') is distinct from 'boolean' then
      raise exception 'Invalid card suspended flag' using errcode = '22P02';
    end if;
    v_suspended := (p_primary_card->>'suspended')::boolean;
  end if;

  if pg_catalog.jsonb_typeof(p_primary_card->'createdAt') is distinct from 'number'
    or pg_catalog.jsonb_typeof(p_primary_card->'updatedAt') is distinct from 'number'
    or pg_catalog.jsonb_typeof(p_primary_card->'srs') is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_primary_card->'srs'->'dueAt') is distinct from 'number'
  then
    raise exception 'Invalid card timestamps' using errcode = '22P02';
  end if;

  begin
    v_created_at := (p_primary_card->>'createdAt')::bigint;
    v_updated_at := (p_primary_card->>'updatedAt')::bigint;
    v_due_at := (p_primary_card->'srs'->>'dueAt')::bigint;
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid card timestamps' using errcode = '22P02';
  end;

  if pg_catalog.jsonb_typeof(p_sibling_cards) is distinct from 'array'
    or pg_catalog.jsonb_array_length(p_sibling_cards) > 2
  then
    raise exception 'Invalid sibling cards payload' using errcode = '22P02';
  end if;

  for v_sib_rec in
    select elem from pg_catalog.jsonb_array_elements(p_sibling_cards) as t(elem)
  loop
    v_sib := v_sib_rec.elem;
    if pg_catalog.jsonb_typeof(v_sib) is distinct from 'object' then
      raise exception 'Invalid sibling card descriptor' using errcode = '22P02';
    end if;
    if pg_catalog.jsonb_typeof(v_sib->'id') is distinct from 'string'
      or pg_catalog.jsonb_typeof(v_sib->'cardType') is distinct from 'string'
    then
      raise exception 'Invalid sibling card descriptor fields' using errcode = '22P02';
    end if;

    v_sib_id := nullif(pg_catalog.btrim(v_sib->>'id'), '');
    v_sib_type := v_sib->>'cardType';

    if v_sib_id is null
      or char_length(v_sib_id) > 120
      or v_sib_id = v_primary_id
      or v_sib_id = any(v_seen_sib_ids)
    then
      raise exception 'Invalid or duplicate sibling card id' using errcode = '22P02';
    end if;
    if v_sib_type not in ('basic', 'reverse', 'typed')
      or v_sib_type = v_primary_type
      or v_sib_type = any(v_seen_sib_types)
    then
      raise exception 'Invalid or duplicate sibling card type' using errcode = '22P02';
    end if;

    v_seen_sib_ids := v_seen_sib_ids || v_sib_id;
    v_seen_sib_types := v_seen_sib_types || v_sib_type;
  end loop;

  if not exists (
    select 1
    from public.decks
    where id = v_deck_id
      and user_id = v_uid
  ) then
    raise exception 'Target deck not found' using errcode = 'P0002';
  end if;

  -- Serialize sibling existence checks per (user, deck, normalized term) for this transaction.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_uid::text || pg_catalog.chr(31) || v_deck_id || pg_catalog.chr(31) || v_norm_term,
      0
    )
  );

  select coalesce(pg_catalog.array_agg(distinct card_type), array[]::text[])
  into v_existing_types
  from public.cards
  where user_id = v_uid
    and deck_id = v_deck_id
    and norm_term = v_norm_term;

  insert into public.cards (
    id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
    collocations, synonyms, antonyms, tags,
    suspended, state, ease_factor, interval_days, reps, lapses, step_index,
    due_at, last_reviewed_at, created_at, updated_at
  ) values (
    v_primary_id, v_uid, v_deck_id, v_primary_type, v_term, v_norm_term, v_ipa, v_pos, v_meaning_vi,
    v_collocations, v_synonyms, v_antonyms, v_tags,
    v_suspended, 'new', 2.5, 0, 0, 0, 0,
    v_due_at, null, v_created_at, v_updated_at
  )
  returning * into v_row;

  v_primary_row := pg_catalog.to_jsonb(v_row);
  v_created_rows := pg_catalog.jsonb_build_array(v_primary_row);

  for v_sib_rec in
    select elem from pg_catalog.jsonb_array_elements(p_sibling_cards) as t(elem)
  loop
    v_sib := v_sib_rec.elem;
    v_sib_id := pg_catalog.btrim(v_sib->>'id');
    v_sib_type := v_sib->>'cardType';

    if v_sib_type = any(v_existing_types) then
      v_skipped_types := v_skipped_types || v_sib_type;
    else
      -- Copy all content/deck/state timestamps strictly from validated p_primary_card values.
      insert into public.cards (
        id, user_id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
        collocations, synonyms, antonyms, tags,
        suspended, state, ease_factor, interval_days, reps, lapses, step_index,
        due_at, last_reviewed_at, created_at, updated_at
      ) values (
        v_sib_id, v_uid, v_deck_id, v_sib_type, v_term, v_norm_term, v_ipa, v_pos, v_meaning_vi,
        v_collocations, v_synonyms, v_antonyms, v_tags,
        v_suspended, 'new', 2.5, 0, 0, 0, 0,
        v_due_at, null, v_created_at, v_updated_at
      )
      returning * into v_row;

      v_created_rows := v_created_rows || pg_catalog.jsonb_build_array(pg_catalog.to_jsonb(v_row));
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'card', v_primary_row,
    'createdCards', v_created_rows,
    'skippedTypes', pg_catalog.to_jsonb(v_skipped_types)
  );
end;
$$;

revoke execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb),
  public.create_card_with_variants_tx(jsonb, jsonb)
from public, anon;

grant execute on function
  public.ensure_seeded_tx(jsonb, jsonb),
  public.commit_import_tx(jsonb, text, jsonb, jsonb),
  public.restore_backup_tx(jsonb, jsonb, jsonb, jsonb),
  public.reset_seed_tx(jsonb, jsonb),
  public.create_card_with_variants_tx(jsonb, jsonb)
to authenticated;
