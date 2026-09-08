-- 0007_seed.sql
-- Reference/seed data (spec §11). Idempotent where a unique key exists.
-- NOTE: the full ~250-country ISO list is intended to load from a static JSON
-- seed later; this seeds the football-relevant subset so the app is usable now.

-- ---------------------------------------------------------------------------
-- Countries (subset)
-- ---------------------------------------------------------------------------
insert into countries (code, name_ar, name_en, flag_emoji) values
  ('BH', 'البحرين', 'Bahrain', '🇧🇭'),
  ('SA', 'السعودية', 'Saudi Arabia', '🇸🇦'),
  ('AE', 'الإمارات', 'United Arab Emirates', '🇦🇪'),
  ('KW', 'الكويت', 'Kuwait', '🇰🇼'),
  ('QA', 'قطر', 'Qatar', '🇶🇦'),
  ('OM', 'عُمان', 'Oman', '🇴🇲'),
  ('YE', 'اليمن', 'Yemen', '🇾🇪'),
  ('IQ', 'العراق', 'Iraq', '🇮🇶'),
  ('JO', 'الأردن', 'Jordan', '🇯🇴'),
  ('SY', 'سوريا', 'Syria', '🇸🇾'),
  ('LB', 'لبنان', 'Lebanon', '🇱🇧'),
  ('PS', 'فلسطين', 'Palestine', '🇵🇸'),
  ('EG', 'مصر', 'Egypt', '🇪🇬'),
  ('LY', 'ليبيا', 'Libya', '🇱🇾'),
  ('TN', 'تونس', 'Tunisia', '🇹🇳'),
  ('DZ', 'الجزائر', 'Algeria', '🇩🇿'),
  ('MA', 'المغرب', 'Morocco', '🇲🇦'),
  ('SD', 'السودان', 'Sudan', '🇸🇩'),
  ('IR', 'إيران', 'Iran', '🇮🇷'),
  ('JP', 'اليابان', 'Japan', '🇯🇵'),
  ('KR', 'كوريا الجنوبية', 'South Korea', '🇰🇷'),
  ('CN', 'الصين', 'China', '🇨🇳'),
  ('AU', 'أستراليا', 'Australia', '🇦🇺'),
  ('TH', 'تايلاند', 'Thailand', '🇹🇭'),
  ('IN', 'الهند', 'India', '🇮🇳'),
  ('UZ', 'أوزبكستان', 'Uzbekistan', '🇺🇿'),
  ('ID', 'إندونيسيا', 'Indonesia', '🇮🇩'),
  ('MY', 'ماليزيا', 'Malaysia', '🇲🇾'),
  ('BR', 'البرازيل', 'Brazil', '🇧🇷'),
  ('AR', 'الأرجنتين', 'Argentina', '🇦🇷'),
  ('FR', 'فرنسا', 'France', '🇫🇷'),
  ('DE', 'ألمانيا', 'Germany', '🇩🇪'),
  ('ES', 'إسبانيا', 'Spain', '🇪🇸'),
  ('GB', 'بريطانيا', 'United Kingdom', '🇬🇧'),
  ('PT', 'البرتغال', 'Portugal', '🇵🇹'),
  ('IT', 'إيطاليا', 'Italy', '🇮🇹'),
  ('NG', 'نيجيريا', 'Nigeria', '🇳🇬'),
  ('GH', 'غانا', 'Ghana', '🇬🇭'),
  ('SN', 'السنغال', 'Senegal', '🇸🇳'),
  ('CM', 'الكاميرون', 'Cameroon', '🇨🇲')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Seasons 1970-1971 .. 2025-2026
-- ---------------------------------------------------------------------------
insert into seasons (label, start_date, end_date)
select
  y::text || '-' || (y + 1)::text,
  make_date(y, 8, 1),
  make_date(y + 1, 6, 30)
from generate_series(1970, 2025) as y
on conflict (label) do nothing;

-- ---------------------------------------------------------------------------
-- Bahraini clubs (starter list — confirm/adjust with curator)
-- ---------------------------------------------------------------------------
insert into teams (name_ar, team_type, country_code)
select v.name_ar, 'club'::team_type, 'BH'
from (values
  ('المحرق'), ('الرفاع'), ('النجمة'), ('المنامة'), ('الحد'),
  ('البسيتين'), ('الشباب'), ('الأهلي'), ('الحالة'), ('مالكية'),
  ('الرفاع الشرقي'), ('سترة'), ('الاتحاد'), ('البحرين'), ('التضامن'),
  ('بني جمرة'), ('الخالدية'), ('قلالي'), ('عالي'), ('مدينة عيسى')
) as v(name_ar)
where not exists (
  select 1 from teams t where t.name_ar = v.name_ar and t.team_type = 'club'
);

-- ---------------------------------------------------------------------------
-- Bahrain national teams
-- ---------------------------------------------------------------------------
insert into teams (name_ar, name_en, team_type, age_category, country_code)
select v.name_ar, v.name_en, 'national_team'::team_type, v.cat::age_category, 'BH'
from (values
  ('منتخب البحرين', 'Bahrain', 'senior'),
  ('منتخب البحرين الأولمبي', 'Bahrain Olympic', 'olympic'),
  ('منتخب البحرين تحت 23', 'Bahrain U23', 'u23'),
  ('منتخب البحرين تحت 20', 'Bahrain U20', 'u20'),
  ('منتخب البحرين تحت 17', 'Bahrain U17', 'u17')
) as v(name_ar, name_en, cat)
where not exists (
  select 1 from teams t
  where t.team_type = 'national_team' and t.age_category = v.cat::age_category
    and t.country_code = 'BH'
);

-- ---------------------------------------------------------------------------
-- Bahrain stadiums (names only — capacities left null; curator to confirm)
-- ---------------------------------------------------------------------------
insert into stadiums (name_ar, city, country_code)
select v.name_ar, 'البحرين', 'BH'
from (values
  ('استاد البحرين الوطني'),
  ('مدينة خليفة الرياضية'),
  ('استاد النادي الأهلي'),
  ('استاد المحرق'),
  ('استاد الرفاع'),
  ('استاد مدينة عيسى الوطني'),
  ('استاد النجمة'),
  ('ملعب نادي البحرين')
) as v(name_ar)
where not exists (select 1 from stadiums s where s.name_ar = v.name_ar);

-- ---------------------------------------------------------------------------
-- Common competitions
-- ---------------------------------------------------------------------------
insert into competitions (name_ar, competition_type, scope, organizer)
select v.name_ar, v.ctype::competition_type, v.cscope::competition_scope, v.org
from (values
  ('الدوري الممتاز', 'league', 'local', 'BFA'),
  ('كأس جلالة الملك', 'cup', 'local', 'BFA'),
  ('كأس السوبر', 'super_cup', 'local', 'BFA'),
  ('كأس الاتحاد', 'cup', 'local', 'BFA'),
  ('دوري الدرجة الأولى', 'league', 'local', 'BFA'),
  ('كأس الاتحاد الآسيوي', 'cup', 'asian', 'AFC'),
  ('دوري أبطال آسيا', 'league', 'asian', 'AFC'),
  ('كأس الخليج للأندية', 'cup', 'gulf', 'AGCFF'),
  ('كأس محمد السادس للأندية', 'cup', 'arab', 'UAFA')
) as v(name_ar, ctype, cscope, org)
where not exists (
  select 1 from competitions c where c.name_ar = v.name_ar
);
