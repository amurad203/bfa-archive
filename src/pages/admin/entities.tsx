import { EntityListPage } from '@/components/EntityListPage'
import { EditionsEditor } from './EditionsEditor'
import {
  CoachStints,
  PersonAwards,
  PlayerTransfers,
  StadiumCapacities,
} from './PersonExtras'
import {
  GenericEntityForm,
  type FieldDef,
} from '@/components/GenericEntityForm'

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------
// Partial birth and death dates (Phase 2 §3): precision + only the parts known.
const birthFields: FieldDef[] = [
  {
    name: 'date_of_birth',
    label: 'تاريخ الميلاد',
    type: 'partialDate',
    partial: 'birth',
    full: true,
    hint: 'اختر دقة التاريخ: كامل، شهر وسنة، سنة فقط، سنة تقريبية، نطاق سنوات أو غير معروف',
  },
  { name: 'birth_source_id', label: 'مصدر تاريخ الميلاد', type: 'source' },
  { name: 'birth_note', label: 'ملاحظات تاريخ الميلاد', type: 'text' },
]
const deathField: FieldDef = {
  name: 'death_date',
  label: 'تاريخ الوفاة',
  type: 'partialDate',
  partial: 'death',
  precisions: ['full', 'month', 'year', 'approx_year', 'unknown'],
  revealLabel: 'متوفى',
  full: true,
}

const positionOpts = [
  { value: 'GK', label: 'حارس' },
  { value: 'DF', label: 'دفاع' },
  { value: 'MF', label: 'وسط' },
  { value: 'FW', label: 'هجوم' },
]
const footOpts = [
  { value: 'right', label: 'يمنى' },
  { value: 'left', label: 'يسرى' },
  { value: 'both', label: 'كلتاهما' },
]
const playerFields: FieldDef[] = [
  {
    name: 'name_ar',
    label: 'الاسم بالعربية',
    type: 'text',
    required: true,
    full: true,
    section: 'الهوية',
  },
  { name: 'name_en', label: 'الاسم بالإنجليزية', type: 'text', dir: 'ltr' },
  { name: 'known_as', label: 'الشهرة', type: 'text' },
  {
    name: 'alt_names',
    label: 'أسماء وتهجئات أخرى',
    type: 'list',
    full: true,
    hint: 'افصل بينها بفاصلة — تساعد في البحث ومنع التكرار',
  },
  {
    name: 'nationality_country_code',
    label: 'الجنسية',
    type: 'country',
    section: 'الجنسية والميلاد',
  },
  {
    name: 'second_nationality_code',
    label: 'الجنسية الثانية',
    type: 'country',
    revealLabel: 'يحمل جنسية ثانية',
  },
  ...birthFields,
  { name: 'birth_place', label: 'مكان الميلاد', type: 'text' },
  deathField,
  {
    name: 'position',
    label: 'المركز',
    type: 'select',
    options: positionOpts,
    section: 'المواصفات الفنية',
  },
  {
    name: 'preferred_foot',
    label: 'القدم المفضلة',
    type: 'select',
    options: footOpts,
  },
  {
    name: 'other_positions',
    label: 'مراكز أخرى',
    type: 'list',
    hint: 'مثل: وسط، هجوم',
  },
  { name: 'height_cm', label: 'الطول (سم)', type: 'number' },
  {
    name: 'career_status',
    label: 'الحالة الرياضية',
    type: 'select',
    options: [
      { value: 'active', label: 'مستمر' },
      { value: 'retired', label: 'معتزل' },
    ],
  },
  {
    name: 'photo_url',
    label: 'صورة اللاعب',
    type: 'image',
    folder: 'players',
    full: true,
    section: 'الوسائط',
  },
  {
    name: 'notes',
    label: 'ملاحظات',
    type: 'textarea',
    full: true,
    section: 'ملاحظات',
  },
]

export function PlayersList() {
  return (
    <EntityListPage
      title="اللاعبون"
      table="players"
      select="id, name_ar, name_en, known_as, nationality_country_code"
      orderBy="name_ar"
      countryField="nationality_country_code"
      addPath="/admin/players/new"
      editPath={(id) => `/admin/players/${id}/edit`}
      queryKey="players-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.name_ar as string,
        secondary: (r.name_en as string) ?? (r.known_as as string) ?? null,
      })}
    />
  )
}
export function PlayerForm() {
  return (
    <GenericEntityForm
      table="players"
      listKey="players-list"
      listPath="/admin/players"
      titleNew="إضافة لاعب"
      titleEdit="تعديل لاعب"
      nameField="name_ar"
      dedupeField="name_ar"
      dedupeLink="/players"
      audited
      fields={playerFields}
      extra={(id) => (
        <>
          <PlayerTransfers playerId={id} />
          <PersonAwards column="player_id" personId={id} />
        </>
      )}
    />
  )
}

// ---------------------------------------------------------------------------
// Coaches
// ---------------------------------------------------------------------------
const coachFields: FieldDef[] = [
  {
    name: 'name_ar',
    label: 'الاسم بالعربية',
    type: 'text',
    required: true,
    full: true,
  },
  { name: 'name_en', label: 'الاسم بالإنجليزية', type: 'text', dir: 'ltr' },
  {
    name: 'alt_names',
    label: 'أسماء وتهجئات أخرى',
    type: 'list',
    full: true,
    hint: 'افصل بينها بفاصلة',
  },
  { name: 'nationality_country_code', label: 'الجنسية', type: 'country' },
  ...birthFields,
  { name: 'birth_place', label: 'مكان الميلاد', type: 'text' },
  deathField,
  {
    name: 'player_id',
    label: 'صفحته كلاعب',
    type: 'player',
    revealLabel: 'كان لاعبًا مسجلًا في الأرشيف',
  },
  {
    name: 'photo_url',
    label: 'صورة المدرب',
    type: 'image',
    folder: 'coaches',
    full: true,
  },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function CoachesList() {
  return (
    <EntityListPage
      title="المدربون"
      table="coaches"
      select="id, name_ar, name_en, nationality_country_code"
      orderBy="name_ar"
      countryField="nationality_country_code"
      addPath="/admin/coaches/new"
      editPath={(id) => `/admin/coaches/${id}/edit`}
      queryKey="coaches-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.name_ar as string,
        secondary: (r.name_en as string) ?? null,
      })}
    />
  )
}
export function CoachForm() {
  return (
    <GenericEntityForm
      table="coaches"
      listKey="coaches-list"
      listPath="/admin/coaches"
      titleNew="إضافة مدرب"
      titleEdit="تعديل مدرب"
      nameField="name_ar"
      dedupeField="name_ar"
      dedupeLink="/coaches"
      fields={coachFields}
      extra={(id) => (
        <>
          <CoachStints coachId={id} />
          <PersonAwards column="coach_id" personId={id} />
        </>
      )}
    />
  )
}

// ---------------------------------------------------------------------------
// Referees
// ---------------------------------------------------------------------------
const refereeFields: FieldDef[] = [
  {
    name: 'name_ar',
    label: 'الاسم بالعربية',
    type: 'text',
    required: true,
    full: true,
  },
  { name: 'name_en', label: 'الاسم بالإنجليزية', type: 'text', dir: 'ltr' },
  {
    name: 'alt_names',
    label: 'أسماء وتهجئات أخرى',
    type: 'list',
    full: true,
    hint: 'افصل بينها بفاصلة',
  },
  { name: 'nationality_country_code', label: 'الجنسية', type: 'country' },
  ...birthFields,
  { name: 'birth_place', label: 'مكان الميلاد', type: 'text' },
  {
    name: 'career_start_year',
    label: 'بداية المسيرة التحكيمية (سنة)',
    type: 'number',
  },
  { name: 'career_end_year', label: 'نهاية المسيرة (سنة)', type: 'number' },
  {
    name: 'international_from',
    label: 'حكم دولي منذ (سنة)',
    type: 'number',
    revealLabel: 'يحمل الشارة الدولية',
  },
  {
    name: 'international_to',
    label: 'الشارة الدولية حتى (سنة)',
    type: 'number',
    revealLabel: 'انتهت الشارة الدولية',
  },
  {
    name: 'photo_url',
    label: 'صورة الحكم',
    type: 'image',
    folder: 'referees',
    full: true,
  },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function RefereesList() {
  return (
    <EntityListPage
      title="الحكام"
      table="referees"
      select="id, name_ar, name_en, nationality_country_code"
      orderBy="name_ar"
      countryField="nationality_country_code"
      addPath="/admin/referees/new"
      editPath={(id) => `/admin/referees/${id}/edit`}
      queryKey="referees-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.name_ar as string,
        secondary: (r.name_en as string) ?? null,
      })}
    />
  )
}
export function RefereeForm() {
  return (
    <GenericEntityForm
      table="referees"
      listKey="referees-list"
      listPath="/admin/referees"
      titleNew="إضافة حكم"
      titleEdit="تعديل حكم"
      nameField="name_ar"
      dedupeField="name_ar"
      dedupeLink="/referees"
      audited
      fields={refereeFields}
    />
  )
}

// ---------------------------------------------------------------------------
// Stadiums
// ---------------------------------------------------------------------------
const surfaceOpts = [
  { value: 'grass', label: 'عشب طبيعي' },
  { value: 'turf', label: 'عشب صناعي' },
]
const stadiumFields: FieldDef[] = [
  {
    name: 'name_ar',
    label: 'الاسم بالعربية',
    type: 'text',
    required: true,
    full: true,
  },
  { name: 'name_en', label: 'الاسم بالإنجليزية', type: 'text', dir: 'ltr' },
  { name: 'city', label: 'المدينة', type: 'text' },
  { name: 'country_code', label: 'الدولة', type: 'country' },
  {
    name: 'capacity',
    label: 'السعة',
    type: 'number',
    hint: 'اتركها فارغة إن لم تكن معروفة',
  },
  { name: 'surface', label: 'الأرضية', type: 'select', options: surfaceOpts },
  { name: 'opened_year', label: 'سنة الافتتاح', type: 'number' },
  {
    name: 'former_names',
    label: 'أسماء سابقة',
    type: 'list',
    full: true,
    hint: 'افصل بينها بفاصلة',
  },
  {
    name: 'status',
    label: 'حالة الملعب',
    type: 'select',
    options: [
      { value: 'active', label: 'قيد الاستخدام' },
      { value: 'renovation', label: 'قيد التجديد' },
      { value: 'closed', label: 'مغلق' },
      { value: 'demolished', label: 'مهدوم' },
    ],
  },
  { name: 'closed_year', label: 'سنة الإغلاق أو الهدم', type: 'number' },
  {
    name: 'latitude',
    label: 'خط العرض',
    type: 'number',
    dir: 'ltr',
    hint: 'مثل 26.2235',
  },
  {
    name: 'longitude',
    label: 'خط الطول',
    type: 'number',
    dir: 'ltr',
    hint: 'مثل 50.5876',
  },
  {
    name: 'photo_url',
    label: 'صورة الملعب',
    type: 'image',
    folder: 'stadiums',
    full: true,
  },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function StadiumsList() {
  return (
    <EntityListPage
      title="الملاعب"
      table="stadiums"
      select="id, name_ar, name_en, city"
      orderBy="name_ar"
      addPath="/admin/stadiums/new"
      editPath={(id) => `/admin/stadiums/${id}/edit`}
      queryKey="stadiums-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.name_ar as string,
        secondary: (r.city as string) ?? null,
      })}
    />
  )
}
export function StadiumForm() {
  return (
    <GenericEntityForm
      table="stadiums"
      listKey="stadiums-list"
      listPath="/admin/stadiums"
      titleNew="إضافة ملعب"
      titleEdit="تعديل ملعب"
      nameField="name_ar"
      fields={stadiumFields}
      extra={(id) => <StadiumCapacities stadiumId={id} />}
    />
  )
}

// ---------------------------------------------------------------------------
// Competitions
// ---------------------------------------------------------------------------
const compTypeOpts = [
  { value: 'league', label: 'دوري' },
  { value: 'cup', label: 'كأس' },
  { value: 'super_cup', label: 'سوبر' },
  { value: 'tournament', label: 'بطولة' },
  { value: 'qualifier', label: 'تصفيات' },
  { value: 'friendly', label: 'ودية' },
]
const scopeOpts = [
  { value: 'local', label: 'محلي' },
  { value: 'gulf', label: 'خليجي' },
  { value: 'arab', label: 'عربي' },
  { value: 'asian', label: 'آسيوي' },
  { value: 'world', label: 'عالمي' },
  { value: 'friendly', label: 'ودي' },
]
const competitionFields: FieldDef[] = [
  {
    name: 'name_ar',
    label: 'الاسم بالعربية',
    type: 'text',
    required: true,
    full: true,
  },
  { name: 'name_en', label: 'الاسم بالإنجليزية', type: 'text', dir: 'ltr' },
  { name: 'organizer', label: 'المنظّم', type: 'text' },
  {
    name: 'competition_type',
    label: 'النوع',
    type: 'select',
    options: compTypeOpts,
    required: true,
  },
  {
    name: 'scope',
    label: 'النطاق',
    type: 'select',
    options: scopeOpts,
    required: true,
  },
  { name: 'founded_year', label: 'سنة الانطلاق', type: 'number' },
  {
    name: 'tier',
    label: 'الدرجة',
    type: 'number',
    hint: 'للدوريات: 1 = الدرجة الأولى، 2 = الثانية…',
  },
  {
    name: 'former_names',
    label: 'أسماء سابقة',
    type: 'list',
    full: true,
    hint: 'افصل بينها بفاصلة',
  },
  {
    name: 'logo_url',
    label: 'شعار البطولة',
    type: 'image',
    folder: 'logos',
    full: true,
  },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function CompetitionsList() {
  return (
    <EntityListPage
      title="البطولات"
      table="competitions"
      select="id, name_ar, name_en, scope"
      orderBy="name_ar"
      addPath="/admin/competitions/new"
      editPath={(id) => `/admin/competitions/${id}/edit`}
      queryKey="competitions-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.name_ar as string,
        badge: scopeOpts.find((s) => s.value === r.scope)?.label ?? null,
      })}
    />
  )
}
export function CompetitionForm() {
  return (
    <GenericEntityForm
      table="competitions"
      listKey="competitions-list"
      listPath="/admin/competitions"
      titleNew="إضافة بطولة"
      titleEdit="تعديل بطولة"
      nameField="name_ar"
      fields={competitionFields}
      extra={(id) => <EditionsEditor competitionId={id} />}
    />
  )
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------
const seasonFields: FieldDef[] = [
  {
    name: 'label',
    label: 'الموسم',
    type: 'text',
    required: true,
    dir: 'ltr',
    hint: 'مثال: 2024-2025',
    full: true,
  },
  { name: 'start_date', label: 'تاريخ البداية', type: 'date' },
  { name: 'end_date', label: 'تاريخ النهاية', type: 'date' },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function SeasonsList() {
  return (
    <EntityListPage
      title="المواسم"
      table="seasons"
      select="id, label"
      orderBy="label"
      addPath="/admin/seasons/new"
      editPath={(id) => `/admin/seasons/${id}/edit`}
      queryKey="seasons-list"
      toItem={(r) => ({ id: r.id as string, primary: r.label as string })}
    />
  )
}
export function SeasonForm() {
  return (
    <GenericEntityForm
      table="seasons"
      listKey="seasons-list"
      listPath="/admin/seasons"
      titleNew="إضافة موسم"
      titleEdit="تعديل موسم"
      nameField="label"
      fields={seasonFields}
    />
  )
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------
const sourceTypeOpts = [
  { value: 'newspaper', label: 'صحيفة' },
  { value: 'book', label: 'كتاب' },
  { value: 'photo', label: 'صورة' },
  { value: 'archive_photo', label: 'صورة أرشيفية' },
  { value: 'website', label: 'موقع' },
  { value: 'link', label: 'رابط' },
  { value: 'pdf', label: 'PDF' },
  { value: 'video', label: 'فيديو' },
  { value: 'document', label: 'وثيقة' },
  { value: 'interview', label: 'مقابلة' },
]
const sourceFields: FieldDef[] = [
  { name: 'title', label: 'العنوان', type: 'text', required: true, full: true },
  {
    name: 'source_type',
    label: 'النوع',
    type: 'select',
    options: sourceTypeOpts,
    required: true,
  },
  { name: 'author', label: 'المؤلف', type: 'text' },
  { name: 'publication', label: 'الناشر / الصحيفة', type: 'text' },
  { name: 'publication_date', label: 'تاريخ النشر', type: 'date' },
  { name: 'language', label: 'اللغة', type: 'text', dir: 'ltr' },
  { name: 'url', label: 'الرابط', type: 'text', dir: 'ltr', full: true },
  {
    name: 'file_path',
    label: 'مسار الملف',
    type: 'text',
    dir: 'ltr',
    full: true,
  },
  { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
]
export function SourcesList() {
  return (
    <EntityListPage
      title="المصادر"
      table="sources"
      select="id, title, source_type, publication"
      orderBy="title"
      addPath="/admin/sources/new"
      editPath={(id) => `/admin/sources/${id}/edit`}
      queryKey="sources-list"
      toItem={(r) => ({
        id: r.id as string,
        primary: r.title as string,
        secondary: (r.publication as string) ?? null,
        badge:
          sourceTypeOpts.find((s) => s.value === r.source_type)?.label ?? null,
      })}
    />
  )
}
export function SourceForm() {
  return (
    <GenericEntityForm
      table="sources"
      listKey="sources-list"
      listPath="/admin/sources"
      titleNew="إضافة مصدر"
      titleEdit="تعديل مصدر"
      nameField="title"
      fields={sourceFields}
    />
  )
}
