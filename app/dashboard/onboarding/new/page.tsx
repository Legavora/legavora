
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

const languages = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "pt", label: "Portuguese" },
  { value: "it", label: "Italian" },
  { value: "ar", label: "Arabic" },
  { value: "zh", label: "Chinese" },
  { value: "ja", label: "Japanese" },
  { value: "ko", label: "Korean" },
  { value: "hi", label: "Hindi" },
  { value: "nl", label: "Dutch" },
  { value: "ru", label: "Russian" },
  { value: "yo", label: "Yoruba" },
  { value: "ig", label: "Igbo" },
  { value: "ha", label: "Hausa" },
];

const genres = [
  "Literary Fiction",
  "Contemporary Fiction",
  "Historical Fiction",
  "Romance",
  "Mystery and Thriller",
  "Fantasy",
  "Science Fiction",
  "Children's Fiction",
  "Middle Grade Fiction",
  "Young Adult Fiction",
  "Children's Picture Book",
  "Biography",
  "Memoir",
  "Self-Help and Personal Development",
  "Business and Leadership",
  "Religion and Spirituality",
  "Education and Academic",
  "Health and Wellness",
  "Poetry",
  "General Nonfiction",
  "Other",
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-100";

export default function NewPublishingApplicationPage() {
  const router = useRouter();

  const [bookTitle, setBookTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [genre, setGenre] = useState("");
  const [customGenre, setCustomGenre] = useState("");
  const [language, setLanguage] = useState("en");
  const [customLanguage, setCustomLanguage] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(false);
  const [applicationNumber, setApplicationNumber] = useState("");

  const requestId = useRef<string | null>(null);
  const submissionLock = useRef(false);

  const selectedGenre =
    genre === "Other" ? customGenre.trim() : genre;

  const selectedLanguage =
    language === "other" ? customLanguage.trim() : language;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionLock.current || created) {
      return;
    }

    setError("");

    const title = bookTitle.trim();
    const cleanSubtitle = subtitle.trim();

    if (!title || title.length > 250) {
      setError("Please provide a book title of up to 250 characters.");
      return;
    }

    if (cleanSubtitle.length > 250) {
      setError("Your subtitle must not exceed 250 characters.");
      return;
    }

    if (selectedGenre.length > 150) {
      setError("Your genre must not exceed 150 characters.");
      return;
    }

    if (genre === "Other" && !selectedGenre) {
      setError("Please enter your book genre.");
      return;
    }

    if (
      !selectedLanguage ||
      selectedLanguage.length > 35 ||
      !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(
        selectedLanguage
      )
    ) {
      setError("Please provide a valid book language.");
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      if (!requestId.current) {
        requestId.current = crypto.randomUUID();
      }

      const response = await fetch(
        "/api/author/onboarding/create",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({
            request_id: requestId.current,
            book_title: title,
            subtitle: cleanSubtitle || null,
            genre: selectedGenre || null,
            book_language: selectedLanguage,
          }),
        }
      );

      const result = await response.json().catch(() => null);

      if (response.status === 401) {
        setError(
          "Your session has expired. Please sign in again before continuing."
        );
        return;
      }

      if (response.status === 403) {
        setError(
          "You do not have permission to create a publishing application."
        );
        return;
      }

      if (!response.ok || result?.ok !== true) {
        setError(
          typeof result?.message === "string"
            ? result.message
            : "Unable to confirm application creation. Please try again without leaving this page."
        );
        return;
      }

      setApplicationNumber(
        String(result.application_number ?? "")
      );

      setCreated(true);
      router.refresh();
    } catch {
      setError(
        "We could not confirm your application creation. Check your connection and try again without leaving this page."
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
        <Link
          href="/dashboard/onboarding"
          className="mb-7 inline-flex items-center text-sm font-medium text-slate-600 hover:text-slate-950"
        >
          ← Back to publishing applications
        </Link>

        <section className="mb-8 rounded-3xl bg-slate-950 px-7 py-10 text-white sm:px-10">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-amber-400">
            Legavora Author Services
          </p>

          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Start your publishing journey
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
            Tell us about your book and begin preparing your
            professional publishing application. Our team will
            use your completed application to understand your
            goals and recommend the right publishing services.
          </p>

          <div className="mt-6 inline-flex rounded-full border border-white/20 px-4 py-2 text-xs font-medium text-amber-300">
            New publishing application
          </div>
        </section>

        <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            {created ? (
              <div role="status" className="py-8">
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">
                  ✓
                </div>

                <h2 className="text-2xl font-semibold text-slate-950">
                  Your application has been created
                </h2>

                <p className="mt-3 leading-7 text-slate-600">
                  Your publishing application has been saved
                  as a draft. It has not yet been submitted
                  for professional assessment.
                </p>

                {applicationNumber && (
                  <div className="mt-6 rounded-xl bg-slate-50 p-5">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      Application reference
                    </p>
                    <p className="mt-2 text-lg font-semibold text-slate-950">
                      {applicationNumber}
                    </p>
                  </div>
                )}

                <Link
                  href="/dashboard/onboarding"
                  className="mt-7 inline-flex rounded-xl bg-slate-950 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  View publishing applications
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <div className="mb-8 flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 font-semibold text-amber-800">
                    01
                  </div>

                  <div>
                    <h2 className="text-xl font-semibold text-slate-950">
                      Introduce your book
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      Provide the basic information needed to
                      establish your application.
                    </p>
                  </div>
                </div>

                <fieldset disabled={submitting} className="space-y-6">
                  <div>
                    <label
                      htmlFor="book-title"
                      className="mb-2 block text-sm font-semibold text-slate-900"
                    >
                      Book title
                      <span className="ml-2 text-xs font-normal text-amber-700">
                        Required
                      </span>
                    </label>

                    <input
                      id="book-title"
                      type="text"
                      required
                      maxLength={250}
                      value={bookTitle}
                      onChange={(event) =>
                        setBookTitle(event.target.value)
                      }
                      placeholder="Enter your book or working title"
                      className={inputClass}
                    />

                    <p className="mt-2 text-xs text-slate-500">
                      You can use a working title if your final
                      title has not been decided.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="subtitle"
                      className="mb-2 block text-sm font-semibold text-slate-900"
                    >
                      Subtitle
                    </label>

                    <input
                      id="subtitle"
                      type="text"
                      maxLength={250}
                      value={subtitle}
                      onChange={(event) =>
                        setSubtitle(event.target.value)
                      }
                      placeholder="Enter your subtitle, if applicable"
                      className={inputClass}
                    />

                    <p className="mt-2 text-xs text-slate-500">
                      Optional.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="genre"
                      className="mb-2 block text-sm font-semibold text-slate-900"
                    >
                      Primary book genre
                    </label>

                    <select
                      id="genre"
                      value={genre}
                      onChange={(event) =>
                        setGenre(event.target.value)
                      }
                      className={inputClass}
                    >
                      <option value="">
                        Select a genre
                      </option>

                      {genres.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>

                    {genre === "Other" && (
                      <div className="mt-3">
                        <label
                          htmlFor="custom-genre"
                          className="mb-2 block text-sm font-medium text-slate-700"
                        >
                          Specify your genre
                        </label>

                        <input
                          id="custom-genre"
                          type="text"
                          required
                          maxLength={150}
                          value={customGenre}
                          onChange={(event) =>
                            setCustomGenre(event.target.value)
                          }
                          className={inputClass}
                          placeholder="Enter your book genre"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="language"
                      className="mb-2 block text-sm font-semibold text-slate-900"
                    >
                      Book language
                    </label>

                    <select
                      id="language"
                      value={language}
                      onChange={(event) =>
                        setLanguage(event.target.value)
                      }
                      className={inputClass}
                    >
                      {languages.map((item) => (
                        <option
                          key={item.value}
                          value={item.value}
                        >
                          {item.label}
                        </option>
                      ))}

                      <option value="other">
                        Other language
                      </option>
                    </select>

                    {language === "other" && (
                      <div className="mt-3">
                        <label
                          htmlFor="custom-language"
                          className="mb-2 block text-sm font-medium text-slate-700"
                        >
                          Language code
                        </label>

                        <input
                          id="custom-language"
                          type="text"
                          required
                          maxLength={35}
                          value={customLanguage}
                          onChange={(event) =>
                            setCustomLanguage(event.target.value)
                          }
                          placeholder="For example, sw or en-GB"
                          className={inputClass}
                        />
                      </div>
                    )}

                    <p className="mt-2 text-xs text-slate-500">
                      Select the primary language in which your
                      book is written.
                    </p>
                  </div>
                </fieldset>

                <div className="mt-8 rounded-xl border border-amber-100 bg-amber-50/60 p-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    You are creating a draft
                  </h3>

                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Creating an application does not commit you
                    to a publishing package, require payment,
                    or automatically submit your book for review.
                    You can complete your application before
                    submitting it to our team.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700"
                  >
                    {error}
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">
                  {submitting ? (
                    <span className="text-sm text-slate-400">
                      Please wait...
                    </span>
                  ) : (
                    <Link
                      href="/dashboard/onboarding"
                      className="text-sm font-medium text-slate-600 hover:text-slate-950"
                    >
                      Cancel
                    </Link>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !bookTitle.trim()}
                    className="rounded-xl bg-slate-950 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting
                      ? "Creating application..."
                      : "Create publishing application"}
                  </button>
                </div>
              </form>
            )}
          </section>

          <aside className="space-y-6">
            <section className="rounded-2xl bg-slate-950 p-6 text-white">
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
                Your publishing journey
              </p>

              <h2 className="mt-3 text-lg font-semibold">
                From manuscript to publication
              </h2>

              <div className="mt-6 space-y-5">
                {[
                  "Book information",
                  "Manuscript and publication status",
                  "Publishing objectives",
                  "Marketing and author growth",
                  "Services and investment",
                  "Review and submission",
                ].map((item, index) => (
                  <div
                    key={item}
                    className="flex items-start gap-3"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        index === 0
                          ? "bg-amber-400 text-slate-950"
                          : "border border-slate-700 text-slate-400"
                      }`}
                    >
                      {index + 1}
                    </span>

                    <p
                      className={`pt-1 text-sm leading-5 ${
                        index === 0
                          ? "font-semibold text-white"
                          : "text-slate-300"
                      }`}
                    >
                      {item}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-semibold text-slate-950">
                Professional author profile
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Your professional author profile must be
                completed before you submit a publishing
                application for assessment.
              </p>

              <Link
                href="/dashboard/profile"
                className="mt-5 block rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Manage professional profile
              </Link>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-semibold text-slate-950">
                Need assistance?
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Our team is available to help you prepare
                your publishing application.
              </p>

              <Link
                href="/dashboard/support"
                className="mt-5 block rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Visit support centre
              </Link>
            </section>
          </aside>
        </div>

        <footer className="mt-12 flex flex-wrap justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
          <span>
            © 2026 Legavora Global Services Ltd.
          </span>
          <span>
            Publishing, Marketing &amp; Author Growth
          </span>
        </footer>
      </div>
    </main>
  );
}
