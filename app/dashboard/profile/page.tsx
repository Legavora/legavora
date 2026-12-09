
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
import AuthorProfessionalProfile from '@/components/AuthorProfessionalProfile';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Professional Author Profile | Legavora',
  description:
    'Manage your professional author identity, publishing experience and author growth objectives.',
  robots: {
    index: false,
    follow: false,
  },
};

// ==============================================
// LEGAVORA PROFESSIONAL AUTHOR PROFILE PAGE
// Protected author workspace
// ==============================================

export default async function AuthorProfilePage() {

  // ============================================
  // 1. Verify authenticated user
  // ============================================

  const { db, user } = await currentUser();

  if (!user) {
    redirect('/login');
  }

  // ============================================
  // 2. Verify account identity and role
  // ============================================

  const {
    data: account,
    error: accountError,
  } = await db
    .from('profiles')
    .select('id, role, full_name, author_number')
    .eq('id', user.id)
    .maybeSingle();

  // ============================================
  // 3. Handle account verification failure
  // ============================================

  if (accountError || !account) {

    if (accountError) {
      console.error(
        'Professional author profile account verification failed:',
        {
          code: accountError.code,
        }
      );
    }

    return (
      <main className="min-h-screen bg-slate-50 px-5 py-16">
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">

          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
            Legavora Author Workspace
          </p>

          <h1 className="mt-4 text-2xl font-semibold text-slate-900">
            Account verification unavailable
          </h1>

          <p className="mt-4 text-sm leading-7 text-slate-600">
            We could not verify your account information.
            Please return to your dashboard and try again.
            If the problem continues, contact Legavora
            support.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">

            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              Return to dashboard
            </Link>

            <Link
              href="/dashboard/profile"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Try again
            </Link>

          </div>
        </div>
      </main>
    );
  }

  // ============================================
  // 4. Restrict access to author accounts
  // ============================================

  if (account.role !== 'author') {
    redirect('/dashboard');
  }

  // ============================================
  // 5. Prepare account display information
  // ============================================

  const authorName =
    typeof account.full_name === 'string' &&
    account.full_name.trim().length > 0

      ? account.full_name.trim()

      : 'Author';

  const authorNumber =
    account.author_number !== null &&
    account.author_number !== undefined

      ? String(account.author_number)

      : null;

  // ============================================
  // 6. Render protected author profile page
  // ============================================

  return (
    <main className="min-h-screen bg-slate-50">

      {/* ======================================
          WORKSPACE HEADER
      ======================================= */}

      <header className="border-b border-slate-200 bg-white">

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-6 sm:px-8">

          <div>
            <Link
              href="/dashboard"
              className="text-xl font-semibold tracking-tight text-slate-900"
            >
              Legavora
              <span className="text-amber-700">.</span>
            </Link>

            <p className="mt-1 text-xs font-medium uppercase tracking-widest text-slate-500">
              Author Workspace
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">

            <div className="hidden text-right sm:block">

              <p className="text-sm font-semibold text-slate-800">
                {authorName}
              </p>

              {authorNumber && (
                <p className="mt-1 text-xs text-slate-500">
                  Author ID: {authorNumber}
                </p>
              )}

            </div>

            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Back to dashboard
            </Link>

          </div>

        </div>

      </header>

      {/* ======================================
          MAIN WORKSPACE CONTENT
      ======================================= */}

      <div className="mx-auto max-w-7xl px-5 py-7 sm:px-8 sm:py-10">

        {/* ====================================
            BREADCRUMB NAVIGATION
        ===================================== */}

        <nav
          aria-label="Breadcrumb"
          className="mb-7 flex flex-wrap items-center gap-3 text-sm"
        >

          <Link
            href="/dashboard"
            className="text-slate-500 transition hover:text-slate-900"
          >
            Dashboard
          </Link>

          <span
            aria-hidden="true"
            className="text-slate-300"
          >
            /
          </span>

          <span
            aria-current="page"
            className="font-medium text-slate-800"
          >
            Professional profile
          </span>

        </nav>

        {/* ====================================
            PROFILE WORKSPACE
        ===================================== */}

        <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_300px]">

          {/* ==================================
              INTERACTIVE PROFILE COMPONENT
          =================================== */}

          <div className="min-w-0">
            <AuthorProfessionalProfile />
          </div>

          {/* ==================================
              AUTHOR WORKSPACE SIDEBAR
          =================================== */}

          <aside className="space-y-5 xl:sticky xl:top-6">

            {/* AUTHOR ACCOUNT INFORMATION */}

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
                Your account
              </p>

              <div className="mt-5 flex items-center gap-4">

                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-900 text-lg font-semibold text-white"
                >
                  {authorName.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0">

                  <h2 className="break-words text-sm font-semibold text-slate-900">
                    {authorName}
                  </h2>

                  <p className="mt-1 text-xs text-slate-500">
                    Legavora Author
                  </p>

                </div>

              </div>

              {authorNumber && (

                <div className="mt-5 border-t border-slate-100 pt-5">

                  <p className="text-xs text-slate-500">
                    Author reference number
                  </p>

                  <p className="mt-2 break-all text-sm font-semibold text-slate-800">
                    {authorNumber}
                  </p>

                </div>

              )}

            </section>

            {/* PROFILE PURPOSE */}

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <h2 className="text-base font-semibold text-slate-900">
                Why complete your profile?
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Your professional information helps our
                publishing team understand your background,
                objectives and service requirements.
              </p>

              <ul className="mt-5 space-y-4">

                {[
                  'Personalized publishing recommendations',
                  'More relevant professional assessments',
                  'Better publishing project planning',
                  'Tailored marketing and growth strategies',
                  'Eligibility to submit publishing applications',
                ].map((item) => (

                  <li
                    key={item}
                    className="flex items-start gap-3"
                  >

                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-50 text-xs font-semibold text-amber-800"
                    >
                      ✓
                    </span>

                    <span className="text-sm leading-5 text-slate-600">
                      {item}
                    </span>

                  </li>

                ))}

              </ul>

            </section>

            {/* PUBLISHING JOURNEY */}

            <section className="rounded-2xl bg-slate-900 p-6 text-white">

              <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
                Your publishing journey
              </p>

              <h2 className="mt-3 text-lg font-semibold">
                From ambition to publication
              </h2>

              <div className="mt-6 space-y-5">

                {[
                  'Complete your professional profile',
                  'Prepare your publishing application',
                  'Receive a professional assessment',
                  'Review your recommended publishing plan',
                  'Begin your approved publishing project',
                ].map((item, index) => (

                  <div
                    key={item}
                    className="flex items-start gap-3"
                  >

                    <span
                      className={
                        index === 0
                          ? 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-300 text-xs font-bold text-slate-900'
                          : 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 text-xs font-medium text-slate-300'
                      }
                    >
                      {index + 1}
                    </span>

                    <p
                      className={
                        index === 0
                          ? 'pt-1 text-sm font-medium leading-5 text-white'
                          : 'pt-1 text-sm leading-5 text-slate-300'
                      }
                    >
                      {item}
                    </p>

                  </div>

                ))}

              </div>

              <Link
                href="/dashboard/onboarding"
                className="mt-7 inline-flex w-full items-center justify-center rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
              >
                Publishing applications
              </Link>

            </section>

            {/* AUTHOR SUPPORT */}

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

              <h2 className="text-base font-semibold text-slate-900">
                Need assistance?
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Our team is available to assist you with
                your professional profile and publishing
                application requirements.
              </p>

              <Link
                href="/dashboard/support"
                className="mt-5 inline-flex w-full items-center justify-center rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Visit support centre
              </Link>

            </section>

          </aside>

        </div>

      </div>

      {/* ======================================
          WORKSPACE FOOTER
      ======================================= */}

      <footer className="mt-5 border-t border-slate-200 bg-white">

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 sm:px-8">

          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} Legavora Global Services Ltd.
          </p>

          <p className="text-xs text-slate-500">
            Publishing, Marketing &amp; Author Growth
          </p>

        </div>

      </footer>

    </main>
  );
}
