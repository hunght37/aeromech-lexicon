-- Additive migration: add multiple choice card types ('mcq_en_vi', 'mcq_vi_en')
-- Safe to apply before deploying the updated application (preserves compatibility with 3-type app).

-- 1. Widen public.cards card_type CHECK constraint via dynamic pg_constraint lookup
do $$
declare
  v_constraint_name text;
begin
  for v_constraint_name in
    select conname
    from pg_catalog.pg_constraint
    where conrelid = 'public.cards'::regclass
      and contype = 'c'
      and pg_catalog.pg_get_constraintdef(oid) like '%card_type%'
  loop
    execute format('alter table public.cards drop constraint %I', v_constraint_name);
  end loop;
end
$$;

alter table public.cards
  add constraint cards_card_type_check
  check (card_type in ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'));

-- 2. Update public.bulk_cards_tx to allow all 5 card types (SECURITY INVOKER, search_path = '')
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
    if p_card_type is null or p_card_type not in ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en') then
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

-- 3. Update public.create_card_with_variants_tx (no definition_en, 5 types, <= 4 siblings)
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
  if v_primary_type not in ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en') then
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
    or pg_catalog.jsonb_array_length(p_sibling_cards) > 4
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
    if v_sib_type not in ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en')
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
  public.bulk_cards_tx(text, text[], text, text, bigint),
  public.create_card_with_variants_tx(jsonb, jsonb)
from public, anon;

grant execute on function
  public.bulk_cards_tx(text, text[], text, text, bigint),
  public.create_card_with_variants_tx(jsonb, jsonb)
to authenticated;
