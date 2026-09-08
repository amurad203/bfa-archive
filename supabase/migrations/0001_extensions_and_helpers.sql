-- 0001_extensions_and_helpers.sql
-- Extensions and shared helper functions.

-- gen_random_uuid()
create extension if not exists pgcrypto;
-- trigram search for Arabic/English names (typo-tolerant, substring-friendly)
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Arabic normalization
--
-- Postgres ships no built-in `arabic` FTS config, and Arabic name search must
-- ignore tashkeel/tatweel and fold alef/ya/ta-marbuta variants. We normalize
-- into a separate generated column and search that with pg_trgm — proper nouns
-- want fuzzy matching, not stemming. This function is IMMUTABLE so it can back
-- a GENERATED column and a trigram index.
-- ---------------------------------------------------------------------------
create or replace function normalize_ar(input text)
returns text
language sql
immutable
strict
as $$
  select lower(
    btrim(
      regexp_replace(
        translate(
          -- strip tashkeel (harakat, superscript alef) and tatweel
          regexp_replace(coalesce(input, ''), E'[ً-ٰٟـ]', '', 'g'),
          -- fold: أإآٱ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي, ء→(removed)
          E'أإآٱىةؤئء',
          E'اااايهوي'
        ),
        '\s+', ' ', 'g'
      )
    )
  );
$$;

-- Auto-maintain updated_at on any table that has the column.
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- NOTE: the role helpers current_user_role() / is_editor_or_admin() depend on
-- the profiles table and are defined in 0005_rls.sql, after profiles exists.
