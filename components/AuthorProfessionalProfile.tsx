
'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';

// ==============================================
// LEGAVORA PROFESSIONAL AUTHOR PROFILE
// Interactive author profile management
// ==============================================

type ProfileForm = {
  pen_name: string;
  biography: string;
  country_code: string;
  website_url: string;
  preferred_language: string;
  publishing_experience: string;
  published_books_count: string;
  publishing_goals: string;
  target_audience: string;
  marketing_goals: string;
};

type SavedProfile = {
  author_id: string;
  pen_name: string | null;
  biography: string | null;
  country_code: string | null;
  website_url: string | null;
  preferred_language: string;
  publishing_experience: string | null;
  published_books_count: number | null;
  publishing_goals: string | null;
  target_audience: string | null;
  marketing_goals: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type CompletionInformation = {
  is_complete: boolean;
  completion_percentage: number;
  completed_requirements: number;
  total_requirements: number;
  missing_fields: string[];
  missing_requirements: {
    field: string;
    label: string;
  }[];
  completed_at: string | null;
};

type ProfileResponse = {
  ok: boolean;
  code?: string;
  message?: string;
  profile_exists?: boolean;
  profile?: SavedProfile | null;
  expected_updated_at?: string | null;
  completion?: CompletionInformation;
  can_edit?: boolean;
  details?: {
    field: string;
    message: string;
  }[];
};

type Notice = {
  type: 'success' | 'error' | 'warning';
  message: string;
};

// ==============================================
// 1. Default profile values
// ==============================================

const EMPTY_FORM: ProfileForm = {
  pen_name: '',
  biography: '',
  country_code: '',
  website_url: '',
  preferred_language: 'en',
  publishing_experience: '',
  published_books_count: '',
  publishing_goals: '',
  target_audience: '',
  marketing_goals: '',
};

// ==============================================
// 2. Publishing experience options
// ==============================================

const EXPERIENCE_OPTIONS = [
  {
    value: 'first_time_author',
    label: 'First-time author',
  },
  {
    value: 'previously_self_published',
    label: 'Previously self-published',
  },
  {
    value: 'previously_traditionally_published',
    label: 'Previously traditionally published',
  },
  {
    value: 'hybrid_publishing_experience',
    label: 'Both traditional and self-publishing',
  },
  {
    value: 'other',
    label: 'Other publishing experience',
  },
];

// ==============================================
// 3. Preferred language options
// ==============================================

const LANGUAGE_OPTIONS = [
  ['en', 'English'],
  ['en-US', 'English (United States)'],
  ['en-GB', 'English (United Kingdom)'],
  ['fr', 'French'],
  ['de', 'German'],
  ['es', 'Spanish'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['nl', 'Dutch'],
  ['ar', 'Arabic'],
  ['zh', 'Chinese'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['ur', 'Urdu'],
  ['ru', 'Russian'],
  ['uk', 'Ukrainian'],
  ['pl', 'Polish'],
  ['sv', 'Swedish'],
  ['da', 'Danish'],
  ['no', 'Norwegian'],
  ['fi', 'Finnish'],
  ['tr', 'Turkish'],
  ['el', 'Greek'],
  ['he', 'Hebrew'],
  ['id', 'Indonesian'],
  ['ms', 'Malay'],
  ['th', 'Thai'],
  ['vi', 'Vietnamese'],
  ['sw', 'Swahili'],
  ['yo', 'Yoruba'],
  ['ig', 'Igbo'],
  ['ha', 'Hausa'],
  ['af', 'Afrikaans'],
  ['zu', 'Zulu'],
  ['am', 'Amharic'],
];

// ==============================================
// 4. International country codes
// ==============================================

const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ ' +
  'BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY ' +
  'HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT ' +
  'JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ ' +
  'LA LB LC LI LK LR LS LT LU LV LY ' +
  'MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NF NG NI NL NO NP NR NU NZ OM ' +
  'PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA ' +
  'RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
  'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

function getCountryOptions() {
  try {
    const names = new Intl.DisplayNames(
      ['en'],
      { type: 'region' }
    );

    return COUNTRY_CODES.map((code) => ({
      value: code,
      label: names.of(code) || code,
    })).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
  } catch {
    return COUNTRY_CODES.map((code) => ({
      value: code,
      label: code,
    }));
  }
}

const COUNTRY_OPTIONS = getCountryOptions();

// ==============================================
// 5. Shared interface styles
// ==============================================

const inputClass =
  'w-full rounded-xl border border-slate-200 ' +
  'bg-white px-4 py-3 text-sm text-slate-900 ' +
  'outline-none transition ' +
  'placeholder:text-slate-400 ' +
  'focus:border-amber-600 focus:ring-2 ' +
  'focus:ring-amber-100 ' +
  'disabled:cursor-not-allowed ' +
  'disabled:bg-slate-50';

const labelClass =
  'mb-2 block text-sm font-semibold text-slate-800';

const sectionClass =
  'rounded-2xl border border-slate-200 ' +
  'bg-white p-5 shadow-sm sm:p-8';

const primaryButtonClass =
  'inline-flex items-center justify-center ' +
  'rounded-xl bg-slate-900 px-6 py-3 ' +
  'text-sm font-semibold text-white ' +
  'transition hover:bg-slate-700 ' +
  'disabled:cursor-not-allowed ' +
  'disabled:opacity-50';

const secondaryButtonClass =
  'inline-flex items-center justify-center ' +
  'rounded-xl border border-slate-200 ' +
  'bg-white px-5 py-3 text-sm font-semibold ' +
  'text-slate-700 transition hover:bg-slate-50 ' +
  'disabled:cursor-not-allowed ' +
  'disabled:opacity-50';

// ==============================================
// 6. Convert saved profile to editable form
// ==============================================

function toForm(
  profile: SavedProfile | null
): ProfileForm {
  if (!profile) {
    return { ...EMPTY_FORM };
  }

  return {
    pen_name: profile.pen_name ?? '',
    biography: profile.biography ?? '',
    country_code: profile.country_code ?? '',
    website_url: profile.website_url ?? '',
    preferred_language:
      profile.preferred_language ?? 'en',
    publishing_experience:
      profile.publishing_experience ?? '',
    published_books_count:
      profile.published_books_count === null
        ? ''
        : String(profile.published_books_count),
    publishing_goals:
      profile.publishing_goals ?? '',
    target_audience:
      profile.target_audience ?? '',
    marketing_goals:
      profile.marketing_goals ?? '',
  };
}

// ==============================================
// 7. Format timestamps for display only
// ==============================================

function formatDate(value: string | null) {
  if (!value) {
    return 'Not yet available';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Unavailable';
  }

  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

// ==============================================
// 8. Normalize optional input values
// ==============================================

function nullableText(value: string) {
  const normalized = value.trim();

  return normalized.length > 0
    ? normalized
    : null;
}

function validBooksCount(value: string) {
  if (!/^\d+$/.test(value.trim())) {
    return false;
  }

  const count = Number(value);

  return (
    Number.isInteger(count) &&
    count >= 0 &&
    count <= 100000
  );
}

function validLanguage(value: string) {
  return (
    value.length <= 35 &&
    /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(
      value.trim()
    )
  );
}

// ==============================================
// 9. Validate editable profile fields
// ==============================================

function validateForm(form: ProfileForm) {
  const errors: Record<string, string> = {};

  if (form.pen_name.trim().length > 150) {
    errors.pen_name =
      'Pen name must not exceed 150 characters.';
  }

  if (form.biography.trim().length > 5000) {
    errors.biography =
      'Biography must not exceed 5000 characters.';
  }

  if (
    form.country_code &&
    !/^[A-Z]{2}$/.test(form.country_code)
  ) {
    errors.country_code =
      'Please select a valid country.';
  }

  const website = form.website_url.trim();

  if (
    website &&
    (
      website.length < 9 ||
      website.length > 2048 ||
      !/^https:\/\/[^\s]+$/.test(website)
    )
  ) {
    errors.website_url =
      'Please enter an HTTPS website address.';
  }

  if (!validLanguage(form.preferred_language)) {
    errors.preferred_language =
      'Please provide a valid language code.';
  }

  if (
    form.publishing_experience &&
    !EXPERIENCE_OPTIONS.some(
      (option) =>
        option.value === form.publishing_experience
    )
  ) {
    errors.publishing_experience =
      'Please select a valid publishing experience.';
  }

  if (
    form.published_books_count.trim() !== '' &&
    !validBooksCount(form.published_books_count)
  ) {
    errors.published_books_count =
      'Enter a whole number between 0 and 100000.';
  }

  if (
    form.publishing_goals.trim().length > 5000
  ) {
    errors.publishing_goals =
      'Publishing goals must not exceed 5000 characters.';
  }

  if (form.target_audience.trim().length > 3000) {
    errors.target_audience =
      'Target audience must not exceed 3000 characters.';
  }

  if (form.marketing_goals.trim().length > 5000) {
    errors.marketing_goals =
      'Marketing goals must not exceed 5000 characters.';
  }

  return errors;
}

// ==============================================
// 10. Reusable section heading
// ==============================================

function SectionHeading({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-7 flex items-start gap-4">
      <div
        className="
          flex h-11 w-11 shrink-0 items-center
          justify-center rounded-xl
          bg-amber-50 text-sm font-bold
          text-amber-800
        "
      >
        {number}
      </div>

      <div>
        <h2 className="text-xl font-semibold text-slate-900">
          {title}
        </h2>

        <p className="mt-1 text-sm leading-6 text-slate-500">
          {description}
        </p>
      </div>
    </div>
  );
}

// ==============================================
// 11. Reusable field error
// ==============================================

function FieldError({
  message,
}: {
  message?: string;
}) {
  if (!message) {
    return null;
  }

  return (
    <p
      role="alert"
      className="mt-2 text-xs font-medium text-red-700"
    >
      {message}
    </p>
  );
}

// ==============================================
// 12. Reusable text area field
// ==============================================

function TextAreaField({
  id,
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  description,
  requiredForCompletion = false,
  disabled = false,
  error,
  rows = 5,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder: string;
  description?: string;
  requiredForCompletion?: boolean;
  disabled?: boolean;
  error?: string;
  rows?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}

        {requiredForCompletion && (
          <span className="ml-2 text-xs font-normal text-amber-700">
            Required for completion
          </span>
        )}
      </label>

      {description && (
        <p className="mb-3 text-xs leading-5 text-slate-500">
          {description}
        </p>
      )}

      <textarea
        id={id}
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        maxLength={maxLength}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={`${inputClass} resize-y`}
      />

      <div className="mt-2 flex justify-end">
        <span className="text-xs text-slate-400">
          {value.length.toLocaleString()} /{' '}
          {maxLength.toLocaleString()}
        </span>
      </div>

      <FieldError message={error} />
    </div>
  );
}

// ==============================================
// 13. Main professional profile component
// ==============================================

export default function AuthorProfessionalProfile() {
  const [form, setForm] =
    useState<ProfileForm>({ ...EMPTY_FORM });

  const [baseline, setBaseline] =
    useState<ProfileForm>({ ...EMPTY_FORM });

  const [profile, setProfile] =
    useState<SavedProfile | null>(null);

  const [completion, setCompletion] =
    useState<CompletionInformation | null>(null);

  const [expectedUpdatedAt, setExpectedUpdatedAt] =
    useState<string | null>(null);

  const [loading, setLoading] = useState(true);

  const [loaded, setLoaded] = useState(false);

  const [saving, setSaving] = useState(false);

  const [blocked, setBlocked] = useState(false);

  const [canEdit, setCanEdit] = useState(false);

  const [notice, setNotice] =
    useState<Notice | null>(null);

  const [errors, setErrors] =
    useState<Record<string, string>>({});

  const [customLanguage, setCustomLanguage] =
    useState(false);

  const [reloadVersion, setReloadVersion] =
    useState(0);

  const submissionLock = useRef(false);

  const dirty =
    JSON.stringify(form) !== JSON.stringify(baseline);

  const controlsDisabled =
    loading || saving || !loaded || !canEdit;

  // ============================================
  // 14. Retrieve authenticated author's profile
  // ============================================

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      setLoading(true);
      setLoaded(false);
      setCanEdit(false);
      setNotice(null);
      setErrors({});

      try {
        const response = await fetch(
          '/api/author/profile',
          {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
            signal: controller.signal,
          }
        );

        const result: ProfileResponse =
          await response.json();

        if (!response.ok || result.ok !== true) {
          throw new Error(
            result.message ||
              'Unable to retrieve your profile.'
          );
        }

        if (
          !result.completion ||
          typeof result.profile_exists !== 'boolean' ||
          typeof result.can_edit !== 'boolean' ||
          (
            result.profile_exists &&
            (
              !result.profile ||
              typeof result.expected_updated_at !== 'string' ||
              result.profile.updated_at !==
                result.expected_updated_at
            )
          ) ||
          (
            !result.profile_exists &&
            (
              result.profile !== null ||
              result.expected_updated_at !== null
            )
          )
        ) {
          throw new Error(
            'The profile response could not be verified.'
          );
        }

        if (controller.signal.aborted) {
          return;
        }

        const savedProfile =
          result.profile ?? null;

        const nextForm = toForm(savedProfile);

        setProfile(savedProfile);
        setForm(nextForm);
        setBaseline(nextForm);

        setExpectedUpdatedAt(
          result.expected_updated_at ?? null
        );

        setCompletion(result.completion);

        setCanEdit(result.can_edit === true);

        setCustomLanguage(
          !LANGUAGE_OPTIONS.some(
            ([value]) =>
              value === nextForm.preferred_language
          )
        );

        setBlocked(false);
        setLoaded(true);

      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setNotice({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Unable to load your professional profile.',
        });

        setLoaded(false);
        setCanEdit(false);

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProfile();

    return () => controller.abort();

  }, [reloadVersion]);

  // ============================================
  // 15. Protect unsaved changes
  // ============================================

  useEffect(() => {
    if (!dirty && !saving) {
      return;
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener(
      'beforeunload',
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        'beforeunload',
        handleBeforeUnload
      );
    };

  }, [dirty, saving]);

  // ============================================
  // 16. Update individual form fields
  // ============================================

  function updateField(
    field: keyof ProfileForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      return next;
    });

    setNotice((previous) =>
      previous?.type === 'success'
        ? null
        : previous
    );
  }

  // ============================================
  // 17. Live completion preview
  // ============================================

  const requirements = [
    {
      label: 'Country',
      complete:
        /^[A-Z]{2}$/.test(form.country_code),
    },
    {
      label: 'Preferred language',
      complete:
        validLanguage(form.preferred_language),
    },
    {
      label: 'Publishing experience',
      complete: EXPERIENCE_OPTIONS.some(
        (option) =>
          option.value === form.publishing_experience
      ),
    },
    {
      label: 'Number of published books',
      complete:
        validBooksCount(form.published_books_count),
    },
    {
      label: 'Publishing goals',
      complete:
        form.publishing_goals.trim().length > 0 &&
        form.publishing_goals.trim().length <= 5000,
    },
  ];

  const completedRequirements =
    requirements.filter(
      (requirement) => requirement.complete
    ).length;

  const previewPercentage =
    Math.round(
      (completedRequirements / requirements.length) *
        100
    );

  const savedPercentage =
    completion?.completion_percentage ?? 0;

  const profileComplete =
    completion?.is_complete === true;

  // ============================================
  // 18. Reload current database profile
  // ============================================

  function reloadProfile() {
    if (saving || submissionLock.current) {
      return;
    }

    if (
      dirty &&
      !window.confirm(
        'Reloading will discard your unsaved changes. Continue?'
      )
    ) {
      return;
    }

    setReloadVersion(
      (previous) => previous + 1
    );
  }

  // ============================================
  // 19. Restore last saved form
  // ============================================

  function discardChanges() {
    if (
      saving ||
      blocked ||
      !dirty
    ) {
      return;
    }

    if (
      !window.confirm(
        'Discard your unsaved profile changes?'
      )
    ) {
      return;
    }

    setForm({ ...baseline });
    setErrors({});
    setNotice(null);

    setCustomLanguage(
      !LANGUAGE_OPTIONS.some(
        ([value]) =>
          value === baseline.preferred_language
      )
    );
  }

  // ============================================
  // 20. Save complete profile payload
  // ============================================

  async function saveProfile(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      submissionLock.current ||
      saving ||
      loading ||
      !loaded ||
      !canEdit ||
      blocked ||
      (profile !== null && !dirty)
    ) {
      return;
    }

    const validationErrors =
      validateForm(form);

    setErrors(validationErrors);

    if (
      Object.keys(validationErrors).length > 0
    ) {
      setNotice({
        type: 'error',
        message:
          'Please correct the highlighted fields before saving.',
      });

      return;
    }

    submissionLock.current = true;

    setSaving(true);
    setNotice(null);

    try {
      const payload = {
        pen_name:
          nullableText(form.pen_name),

        biography:
          nullableText(form.biography),

        country_code:
          nullableText(form.country_code),

        website_url:
          nullableText(form.website_url),

        preferred_language:
          form.preferred_language.trim(),

        publishing_experience:
          nullableText(form.publishing_experience),

        published_books_count:
          form.published_books_count.trim() === ''
            ? null
            : Number(form.published_books_count),

        publishing_goals:
          nullableText(form.publishing_goals),

        target_audience:
          nullableText(form.target_audience),

        marketing_goals:
          nullableText(form.marketing_goals),

        // Preserve the original database timestamp.
        expected_updated_at:
          expectedUpdatedAt,
      };

      const response = await fetch(
        '/api/author/profile',
        {
          method: 'POST',

          credentials: 'same-origin',

          cache: 'no-store',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify(payload),
        }
      );

      const result: ProfileResponse =
        await response.json();

      // ========================================
      // Stale profile or uncertain save result
      // ========================================

      if (
        response.status === 409 ||
        response.status >= 500
      ) {
        setBlocked(true);

        setNotice({
          type: 'warning',
          message:
            result.message ||
            'Your profile must be refreshed before another save.',
        });

        return;
      }

      if (!response.ok || result.ok !== true) {
        const fieldErrors:
          Record<string, string> = {};

        if (Array.isArray(result.details)) {
          for (const detail of result.details) {
            if (
              detail.field &&
              typeof detail.message === 'string'
            ) {
              fieldErrors[detail.field] =
                detail.message;
            }
          }
        }

        setErrors(fieldErrors);

        if (
          response.status === 401 ||
          response.status === 403
        ) {
          setBlocked(true);
        }

        setNotice({
          type: 'error',
          message:
            result.message ||
            'Unable to save your professional profile.',
        });

        return;
      }

      // ========================================
      // Verify successful API response
      // ========================================

      if (
        result.profile_exists !== true ||
        !result.profile ||
        !result.completion ||
        typeof result.expected_updated_at !== 'string' ||
        result.profile.updated_at !==
          result.expected_updated_at
      ) {
        setBlocked(true);

        setNotice({
          type: 'warning',
          message:
            'The save result could not be confirmed. Reload your profile before continuing.',
        });

        return;
      }

      const nextForm =
        toForm(result.profile);

      setProfile(result.profile);
      setForm(nextForm);
      setBaseline(nextForm);

      setExpectedUpdatedAt(
        result.expected_updated_at
      );

      setCompletion(result.completion);

      setCanEdit(result.can_edit === true);

      setCustomLanguage(
        !LANGUAGE_OPTIONS.some(
          ([value]) =>
            value === nextForm.preferred_language
        )
      );

      setBlocked(false);
      setErrors({});

      setNotice({
        type: 'success',
        message:
          result.message ||
          'Your professional profile has been saved.',
      });

    } catch {
      setBlocked(true);

      setNotice({
        type: 'warning',
        message:
          'The save result could not be confirmed. Reload your profile before attempting another save.',
      });

    } finally {
      submissionLock.current = false;
      setSaving(false);
    }
  }

  // ============================================
  // 21. Loading state
  // ============================================

  if (loading) {
    return (
      <div
        role="status"
        className={sectionClass}
      >
        <div className="animate-pulse space-y-5">
          <div className="h-7 w-2/3 rounded bg-slate-200" />
          <div className="h-4 w-1/2 rounded bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-32 rounded-xl bg-slate-100" />
        </div>

        <p className="mt-5 text-sm text-slate-500">
          Loading your professional author profile...
        </p>
      </div>
    );
  }

  // ============================================
  // 22. Failed retrieval state
  // ============================================

  if (!loaded) {
    return (
      <div className={sectionClass}>
        <h2 className="text-xl font-semibold text-slate-900">
          Profile unavailable
        </h2>

        <p
          role="alert"
          className="mt-3 text-sm leading-6 text-slate-600"
        >
          {notice?.message ||
            'Your professional profile could not be loaded.'}
        </p>

        <button
          type="button"
          onClick={reloadProfile}
          className={`${primaryButtonClass} mt-5`}
        >
          Try again
        </button>
      </div>
    );
  }

  // ============================================
  // 23. Main professional profile interface
  // ============================================

  return (
    <div className="space-y-7">

      {/* ======================================
          PROFILE INTRODUCTION
      ======================================= */}

      <section
        className="
          relative overflow-hidden rounded-3xl
          bg-slate-900 px-6 py-9 text-white
          sm:px-10 sm:py-12
        "
      >
        <div
          aria-hidden="true"
          className="
            absolute -right-24 -top-24
            h-72 w-72 rounded-full
            bg-amber-500/10
          "
        />

        <div className="relative">
          <p
            className="
              text-xs font-semibold uppercase
              tracking-widest text-amber-300
            "
          >
            Legavora Author Workspace
          </p>

          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Professional Author Profile
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
            Tell us about yourself, your publishing
            experience and your ambitions. Your profile
            helps our team understand your needs and
            develop a publishing strategy aligned with
            your goals.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <span
              className="
                rounded-full border border-white/20
                px-4 py-2 text-xs font-medium
                text-white
              "
            >
              {profileComplete
                ? 'Profile complete'
                : 'Profile incomplete'}
            </span>

            <span
              className="
                rounded-full bg-white/10
                px-4 py-2 text-xs
                text-slate-200
              "
            >
              {profile
                ? 'Existing author profile'
                : 'New author profile'}
            </span>
          </div>
        </div>
      </section>

      {/* ======================================
          SAVED PROFILE COMPLETION
      ======================================= */}

      <section className={sectionClass}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">
              Saved profile completion
            </p>

            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-semibold tracking-tight text-slate-900">
                {savedPercentage}%
              </span>

              <span className="text-sm text-slate-500">
                complete
              </span>
            </div>
          </div>

          <span
            className={
              profileComplete
                ? 'rounded-full bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700'
                : 'rounded-full bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800'
            }
          >
            {profileComplete
              ? 'Ready for publishing applications'
              : 'Completion required'}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Saved profile completion"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={savedPercentage}
          className="
            mt-5 h-2.5 overflow-hidden
            rounded-full bg-slate-100
          "
        >
          <div
            className={
              profileComplete
                ? 'h-full rounded-full bg-emerald-600 transition-all'
                : 'h-full rounded-full bg-amber-600 transition-all'
            }
            style={{
              width: `${savedPercentage}%`,
            }}
          />
        </div>

        <p className="mt-4 text-sm leading-6 text-slate-500">
          You can save an incomplete profile and
          return later. All mandatory requirements
          must be completed and saved before you
          submit a publishing application.
        </p>

        {profile && (
          <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">
                Last saved
              </p>

              <p className="mt-1 text-sm font-medium text-slate-800">
                {formatDate(profile.updated_at)}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">
                Profile completed
              </p>

              <p className="mt-1 text-sm font-medium text-slate-800">
                {profile.completed_at
                  ? formatDate(profile.completed_at)
                  : 'Not yet completed'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* ======================================
          SAVE AND ERROR NOTIFICATIONS
      ======================================= */}

      {notice && (
        <div
          role={
            notice.type === 'success'
              ? 'status'
              : 'alert'
          }
          aria-live="polite"
          className={
            notice.type === 'success'
              ? 'rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm leading-6 text-emerald-800'
              : notice.type === 'warning'
                ? 'rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900'
                : 'rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-6 text-red-800'
          }
        >
          {notice.message}
        </div>
      )}

      {blocked && (
        <div
          className="
            rounded-2xl border border-amber-200
            bg-amber-50 p-5
          "
        >
          <h2 className="font-semibold text-amber-900">
            Profile refresh required
          </h2>

          <p className="mt-2 text-sm leading-6 text-amber-800">
            Saving is temporarily disabled to prevent
            accidental overwriting of newer profile
            information. Copy any unsaved text you wish
            to keep before reloading.
          </p>

          <button
            type="button"
            onClick={reloadProfile}
            disabled={saving}
            className={`${secondaryButtonClass} mt-4`}
          >
            Reload latest profile
          </button>
        </div>
      )}

      {/* ======================================
          PROFESSIONAL PROFILE FORM
      ======================================= */}

      <form
        onSubmit={saveProfile}
        noValidate
        className="space-y-7"
      >

        {/* ====================================
            SECTION 01: PROFESSIONAL IDENTITY
        ===================================== */}

        <section className={sectionClass}>
          <SectionHeading
            number="01"
            title="Professional identity"
            description="Introduce yourself and establish your author identity."
          />

          <div className="grid gap-6 sm:grid-cols-2">

            <div>
              <label
                htmlFor="author-pen-name"
                className={labelClass}
              >
                Pen name or author name
              </label>

              <input
                id="author-pen-name"
                type="text"
                value={form.pen_name}
                maxLength={150}
                placeholder="Your professional author name"
                disabled={controlsDisabled}
                onChange={(event) =>
                  updateField(
                    'pen_name',
                    event.target.value
                  )
                }
                aria-invalid={Boolean(errors.pen_name)}
                className={inputClass}
              />

              <p className="mt-2 text-xs text-slate-500">
                Optional. Leave blank if you publish
                under your registered account name.
              </p>

              <FieldError message={errors.pen_name} />
            </div>

            <div>
              <label
                htmlFor="author-country"
                className={labelClass}
              >
                Country

                <span className="ml-2 text-xs font-normal text-amber-700">
                  Required for completion
                </span>
              </label>

              <select
                id="author-country"
                value={form.country_code}
                disabled={controlsDisabled}
                onChange={(event) =>
                  updateField(
                    'country_code',
                    event.target.value
                  )
                }
                aria-invalid={Boolean(errors.country_code)}
                className={inputClass}
              >
                <option value="">
                  Select your country
                </option>

                {form.country_code &&
                  !COUNTRY_OPTIONS.some(
                    (country) =>
                      country.value === form.country_code
                  ) && (
                    <option value={form.country_code}>
                      {form.country_code}
                    </option>
                  )}

                {COUNTRY_OPTIONS.map((country) => (
                  <option
                    key={country.value}
                    value={country.value}
                  >
                    {country.label}
                  </option>
                ))}
              </select>

              <FieldError message={errors.country_code} />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="author-website"
                className={labelClass}
              >
                Author website
              </label>

              <input
                id="author-website"
                type="url"
                value={form.website_url}
                maxLength={2048}
                placeholder="https://yourauthorwebsite.com"
                disabled={controlsDisabled}
                onChange={(event) =>
                  updateField(
                    'website_url',
                    event.target.value
                  )
                }
                aria-invalid={Boolean(errors.website_url)}
                className={inputClass}
              />

              <p className="mt-2 text-xs text-slate-500">
                Optional. Your website address must
                begin with https://.
              </p>

              <FieldError message={errors.website_url} />
            </div>

            <div className="sm:col-span-2">
              <TextAreaField
                id="author-biography"
                label="Professional author biography"
                value={form.biography}
                onChange={(value) =>
                  updateField('biography', value)
                }
                maxLength={5000}
                rows={6}
                placeholder="Tell us about your background, writing journey, interests, achievements and professional experience."
                description="Share information that will help our publishing team understand you as an author."
                disabled={controlsDisabled}
                error={errors.biography}
              />
            </div>
          </div>
        </section>

        {/* ====================================
            SECTION 02: PUBLISHING BACKGROUND
        ===================================== */}

        <section className={sectionClass}>
          <SectionHeading
            number="02"
            title="Publishing background"
            description="Help us understand your publishing experience and preferred communication language."
          />

          <div className="grid gap-6 sm:grid-cols-2">

            <div>
              <label
                htmlFor="author-language"
                className={labelClass}
              >
                Preferred language

                <span className="ml-2 text-xs font-normal text-amber-700">
                  Required for completion
                </span>
              </label>

              <select
                id="author-language"
                value={
                  customLanguage
                    ? '__custom__'
                    : form.preferred_language
                }
                disabled={controlsDisabled}
                onChange={(event) => {
                  const value = event.target.value;

                  if (value === '__custom__') {
                    setCustomLanguage(true);
                    updateField(
                      'preferred_language',
                      ''
                    );
                  } else {
                    setCustomLanguage(false);
                    updateField(
                      'preferred_language',
                      value
                    );
                  }
                }}
                className={inputClass}
              >
                {LANGUAGE_OPTIONS.map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}

                <option value="__custom__">
                  Other language
                </option>
              </select>

              {customLanguage && (
                <div className="mt-3">
                  <label
                    htmlFor="custom-language-code"
                    className={labelClass}
                  >
                    Language code
                  </label>

                  <input
                    id="custom-language-code"
                    type="text"
                    value={form.preferred_language}
                    maxLength={35}
                    placeholder="For example: en, fr, es-MX"
                    disabled={controlsDisabled}
                    onChange={(event) =>
                      updateField(
                        'preferred_language',
                        event.target.value
                      )
                    }
                    aria-invalid={Boolean(
                      errors.preferred_language
                    )}
                    className={inputClass}
                  />
                </div>
              )}

              <FieldError
                message={errors.preferred_language}
              />
            </div>

            <div>
              <label
                htmlFor="author-experience"
                className={labelClass}
              >
                Publishing experience

                <span className="ml-2 text-xs font-normal text-amber-700">
                  Required for completion
                </span>
              </label>

              <select
                id="author-experience"
                value={form.publishing_experience}
                disabled={controlsDisabled}
                onChange={(event) =>
                  updateField(
                    'publishing_experience',
                    event.target.value
                  )
                }
                aria-invalid={Boolean(
                  errors.publishing_experience
                )}
                className={inputClass}
              >
                <option value="">
                  Select your experience
                </option>

                {EXPERIENCE_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>

              <FieldError
                message={errors.publishing_experience}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="author-books-count"
                className={labelClass}
              >
                Number of published books

                <span className="ml-2 text-xs font-normal text-amber-700">
                  Required for completion
                </span>
              </label>

              <input
                id="author-books-count"
                type="number"
                min={0}
                max={100000}
                step={1}
                inputMode="numeric"
                value={form.published_books_count}
                placeholder="0"
                disabled={controlsDisabled}
                onChange={(event) =>
                  updateField(
                    'published_books_count',
                    event.target.value
                  )
                }
                aria-invalid={Boolean(
                  errors.published_books_count
                )}
                className={`${inputClass} sm:max-w-xs`}
              />

              <p className="mt-2 text-xs leading-5 text-slate-500">
                Enter 0 if you have not published
                a book before.
              </p>

              <FieldError
                message={errors.published_books_count}
              />
            </div>
          </div>
        </section>

        {/* ====================================
            SECTION 03: AUTHOR GROWTH OBJECTIVES
        ===================================== */}

        <section className={sectionClass}>
          <SectionHeading
            number="03"
            title="Publishing and growth objectives"
            description="Describe your ambitions so our team can recommend appropriate publishing and author growth services."
          />

          <div className="space-y-7">

            <TextAreaField
              id="author-publishing-goals"
              label="Publishing goals"
              value={form.publishing_goals}
              onChange={(value) =>
                updateField(
                  'publishing_goals',
                  value
                )
              }
              maxLength={5000}
              rows={6}
              requiredForCompletion
              placeholder="What would you like to achieve through publishing? Tell us about your books, ambitions and long-term publishing plans."
              description="Your goals help us develop relevant publishing recommendations."
              disabled={controlsDisabled}
              error={errors.publishing_goals}
            />

            <TextAreaField
              id="author-target-audience"
              label="Target audience"
              value={form.target_audience}
              onChange={(value) =>
                updateField(
                  'target_audience',
                  value
                )
              }
              maxLength={3000}
              rows={5}
              placeholder="Describe the readers, communities, institutions or markets you would like your books to reach."
              disabled={controlsDisabled}
              error={errors.target_audience}
            />

            <TextAreaField
              id="author-marketing-goals"
              label="Marketing and author growth goals"
              value={form.marketing_goals}
              onChange={(value) =>
                updateField(
                  'marketing_goals',
                  value
                )
              }
              maxLength={5000}
              rows={6}
              placeholder="Tell us about your goals for book visibility, reader engagement, author branding, outreach and sustainable book sales."
              description="Optional. This information can support future marketing and author growth recommendations."
              disabled={controlsDisabled}
              error={errors.marketing_goals}
            />
          </div>
        </section>

        {/* ====================================
            SECTION 04: COMPLETION PREVIEW
        ===================================== */}

        <section className={sectionClass}>
          <SectionHeading
            number="04"
            title="Profile completion"
            description="Review your mandatory profile requirements before saving."
          />

          <div className="rounded-2xl bg-slate-50 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Current form completion
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  {completedRequirements} of 5
                  requirements provided
                </p>
              </div>

              <span className="text-3xl font-semibold text-slate-900">
                {previewPercentage}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Current form completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={previewPercentage}
              className="
                mt-4 h-2 overflow-hidden
                rounded-full bg-slate-200
              "
            >
              <div
                className={
                  previewPercentage === 100
                    ? 'h-full rounded-full bg-emerald-600 transition-all'
                    : 'h-full rounded-full bg-amber-600 transition-all'
                }
                style={{
                  width: `${previewPercentage}%`,
                }}
              />
            </div>

            <div className="mt-6 space-y-3">
              {requirements.map((requirement) => (
                <div
                  key={requirement.label}
                  className="flex items-center gap-3"
                >
                  <span
                    aria-hidden="true"
                    className={
                      requirement.complete
                        ? 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700'
                        : 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 text-xs text-slate-400'
                    }
                  >
                    {requirement.complete ? '✓' : '○'}
                  </span>

                  <span className="flex-1 text-sm text-slate-700">
                    {requirement.label}
                  </span>

                  <span
                    className={
                      requirement.complete
                        ? 'text-xs font-medium text-emerald-700'
                        : 'text-xs text-slate-500'
                    }
                  >
                    {requirement.complete
                      ? 'Provided'
                      : 'Missing'}
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-5 border-t border-slate-200 pt-4 text-xs leading-6 text-slate-500">
              This is a preview of your current form.
              Your official profile completion status
              will only change after a successful save
              confirmed by our system.
            </p>
          </div>
        </section>

        {/* ====================================
            SAVE CONTROLS
        ===================================== */}

        <section
          className="
            rounded-2xl border border-slate-200
            bg-white p-5 shadow-sm sm:p-7
          "
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">
                Save your professional profile
              </h2>

              <p className="mt-2 text-sm leading-6 text-slate-500">
                {saving
                  ? 'Saving your professional information...'
                  : blocked
                    ? 'Reload your profile before saving again.'
                    : dirty
                      ? 'You have unsaved profile changes.'
                      : profile
                        ? 'Your profile information is up to date.'
                        : 'Create your professional author profile.'}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">

              {dirty && !blocked && (
                <button
                  type="button"
                  onClick={discardChanges}
                  disabled={controlsDisabled}
                  className={secondaryButtonClass}
                >
                  Discard changes
                </button>
              )}

              <button
                type="submit"
                disabled={
                  controlsDisabled ||
                  blocked ||
                  (profile !== null && !dirty)
                }
                className={primaryButtonClass}
              >
                {saving
                  ? 'Saving profile...'
                  : profile
                    ? 'Save profile changes'
                    : 'Create professional profile'}
              </button>
            </div>
          </div>

          {notice && (
            <p
              role={
                notice.type === 'success'
                  ? 'status'
                  : 'alert'
              }
              className={
                notice.type === 'success'
                  ? 'mt-4 text-sm text-emerald-700'
                  : 'mt-4 text-sm text-red-700'
              }
            >
              {notice.message}
            </p>
          )}

          {blocked && (
            <button
              type="button"
              onClick={reloadProfile}
              disabled={saving}
              className={`${secondaryButtonClass} mt-4`}
            >
              Reload latest profile
            </button>
          )}
        </section>

      </form>

      {/* ======================================
          PROFESSIONAL PROFILE PRIVACY NOTE
      ======================================= */}

      <div
        className="
          rounded-2xl border border-slate-200
          bg-slate-50 p-5 sm:p-6
        "
      >
        <h2 className="text-sm font-semibold text-slate-800">
          Your professional information
        </h2>

        <p className="mt-2 text-xs leading-6 text-slate-500">
          Your profile supports publishing assessments,
          project planning and author growth
          recommendations. It is accessible to you and
          authorized Legavora management personnel
          under the platform&apos;s access controls.
          It is not automatically published as a
          public author biography.
        </p>
      </div>

    </div>
  );
}
