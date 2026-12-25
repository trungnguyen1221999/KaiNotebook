import type { Metadata } from "next";
import { BookOpenText, Plus, SearchX, Sparkles, Wand2 } from "lucide-react";

import { Greeting } from "@/components/shelf/greeting";
import { CreateNotebookButton } from "@/components/notebooks/create-notebook-dialog";
import { NewNotebookCard } from "@/components/shelf/new-notebook-card";
import { NotebookCard } from "@/components/shelf/notebook-card";
import { requireUser } from "@/lib/auth/session";
import { indexTemplates } from "@/lib/notebooks/templates";
import { getNotebooks, getPublishedTemplates, getSampleNotebooks, getSharedNotebooks } from "@/lib/notebooks/queries";

export const metadata: Metadata = { title: "Notebooks · Kai NoteBook" };

const emptyHints = [
  { icon: BookOpenText, text: "Collect notes, research and ideas in one place" },
  { icon: Wand2, text: "Summarize and rewrite with AI" },
  { icon: Sparkles, text: "Let agents turn notes into tasks and drafts" },
];

function EmptyShelf() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-dashed bg-muted/30 px-6 py-16 text-center sm:py-20">
      {/* Stacked notebook illustration */}
      <div aria-hidden className="relative mx-auto mb-8 h-28 w-40">
        <div className="absolute inset-y-0 left-6 w-20 -rotate-12 rounded-l-sm rounded-r-xl bg-gradient-to-br from-sky-400 to-teal-400 opacity-60 shadow-md" />
        <div className="absolute inset-y-0 right-6 w-20 rotate-12 rounded-l-sm rounded-r-xl bg-gradient-to-br from-orange-300 to-rose-400 opacity-60 shadow-md" />
        <div className="absolute inset-y-0 left-1/2 flex w-20 -translate-x-1/2 items-center justify-center rounded-l-sm rounded-r-xl bg-brand shadow-xl shadow-brand/30">
          <div className="absolute inset-y-0 left-0 w-2 rounded-l-sm bg-gradient-to-r from-black/25 to-transparent" />
          <Plus className="size-7 text-brand-foreground" />
        </div>
      </div>

      <h3 className="relative text-xl font-semibold tracking-tight">Create your first notebook</h3>
      <p className="relative mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Notebooks keep your notes, sources and AI conversations together. Start one to get going.
      </p>

      <CreateNotebookButton size="lg" className="relative mt-6 rounded-xl px-4">
        <Plus data-icon="inline-start" />
        Create notebook
      </CreateNotebookButton>

      <ul className="relative mx-auto mt-10 grid max-w-2xl gap-3 text-left sm:grid-cols-3">
        {emptyHints.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-3 rounded-xl bg-background/70 p-3 ring-1 ring-border">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
              <Icon className="size-4 text-brand-accent" />
            </span>
            <span className="text-sm text-muted-foreground">{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function NotebookShelfPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [user, { q }] = await Promise.all([requireUser("/dashboard"), searchParams]);
  const query = q?.trim() ?? "";
  const [notebooks, shared, samples, offered] = await Promise.all([
    getNotebooks(query),
    query ? Promise.resolve([]) : getSharedNotebooks().catch(() => []),
    query ? Promise.resolve([]) : getSampleNotebooks().catch(() => []),
    // Names the admin-made templates that notebooks use.
    getPublishedTemplates(),
  ]);
  const customTemplates = indexTemplates(offered);
  const firstName = user.name?.trim().split(/\s+/)[0];

  return (
    <main className="relative mx-auto max-w-7xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14">
      <section className="space-y-2">
        <Greeting firstName={firstName} />
        <p className="text-muted-foreground">
          Pick up where you left off, or start something new.
        </p>
      </section>

      {samples.length > 0 && (
        <section className="mt-12" aria-labelledby="samples-heading">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 id="samples-heading" className="text-lg font-semibold tracking-tight">
              Sample notebooks
            </h2>
            <p className="text-sm text-muted-foreground">Read-only, to see what a notebook can hold</p>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {samples.map((notebook) => (
              <NotebookCard key={notebook.id} notebook={notebook} subtitle="Sample notebook · view only" art={notebook.art} customTemplates={customTemplates} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-12" aria-labelledby="shelf-heading">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <h2 id="shelf-heading" className="text-lg font-semibold tracking-tight">
            {query ? `Results for “${query}”` : "Your notebooks"}
          </h2>
          {notebooks.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {notebooks.length} {notebooks.length === 1 ? "notebook" : "notebooks"}
            </p>
          )}
        </div>

        {!query && notebooks.length === 0 ? (
          <EmptyShelf />
        ) : query && notebooks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-20 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-muted">
              <SearchX className="size-6 text-muted-foreground" />
            </span>
            <p className="font-medium">No notebooks match “{query}”</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Try a different search, or clear it to see all your notebooks.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {!query && <NewNotebookCard />}
            {notebooks.map((notebook) => (
              <NotebookCard key={notebook.id} notebook={notebook} customTemplates={customTemplates} />
            ))}
          </div>
        )}
      </section>

      {shared.length > 0 && (
        <section className="mt-14" aria-labelledby="shared-heading">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 id="shared-heading" className="text-lg font-semibold tracking-tight">
              Shared with you
            </h2>
            <p className="text-sm text-muted-foreground">
              {shared.length} {shared.length === 1 ? "notebook" : "notebooks"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {shared.map((notebook) => (
              <NotebookCard key={notebook.id} notebook={notebook} sharedRole={notebook.role === "edit" ? "edit" : "view"} customTemplates={customTemplates} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
