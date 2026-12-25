import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";

import { CoverArt } from "@/components/notebooks/cover-art";
import { SampleCover, isSampleArt } from "@/components/notebooks/sample-cover";
import { NotebookActions } from "@/components/shelf/notebook-actions";
import type { Notebook } from "@/lib/notebooks/queries";
import type { ShareRole } from "@/lib/notebooks/sharing";
import { templateInfo, type CustomTemplates } from "@/lib/notebooks/templates";

/**
 * `sharedRole` marks a notebook someone else shared with the user: no owner actions, a role badge instead. `customTemplates` names the
 * admin-made templates (a notebook using one that isn't known reads as "Custom template").
 */
export function NotebookCard({
  notebook,
  sharedRole,
  customTemplates = {},
  subtitle,
  art,
}: {
  notebook: Notebook;
  sharedRole?: ShareRole;
  customTemplates?: CustomTemplates;
  /** Replaces the template and "updated" line, for a notebook where those mean nothing (a sample). */
  subtitle?: string;
  /** The drawing the API names for a sample's cover; shown instead of the gradient and the emoji. */
  art?: string;
}) {
  const coverClassName =
    "aspect-[3/4] w-full shadow-md shadow-black/10 transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-xl group-hover:shadow-black/15";
  return (
    <div className="group relative">
      <Link
        href={`/notebooks/${notebook.id}`}
        className="flex flex-col gap-3 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {art && isSampleArt(art) ? (
          <SampleCover art={art} className={coverClassName} />
        ) : (
          <CoverArt cover={notebook.cover} imageUrl={notebook.coverImageUrl} className={coverClassName}>
            <div className="absolute inset-0 flex flex-col justify-between p-4 pl-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-white/20 text-xl shadow-sm ring-1 ring-white/30 backdrop-blur-sm">
                {notebook.emoji}
              </span>
              <p className="line-clamp-3 text-sm leading-snug font-semibold break-words text-white drop-shadow-sm">
                {notebook.title}
              </p>
            </div>
          </CoverArt>
        )}

        <div className="space-y-0.5 px-1">
          <p className="truncate text-sm font-medium group-hover:text-foreground">{notebook.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {subtitle ?? (
              <>
                {templateInfo(notebook.template, customTemplates).name} ·{" "}
                {formatDistanceToNowStrict(notebook.updatedAt, { addSuffix: true })}
              </>
            )}
          </p>
        </div>
      </Link>

      {art ? null : sharedRole ? (
        <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/35 px-2 py-0.5 text-[11px] font-medium text-white ring-1 ring-white/20 backdrop-blur-sm transition-transform duration-300 group-hover:-translate-y-1">
          {sharedRole === "edit" ? "Can edit" : "View only"}
        </span>
      ) : (
        // Outside the link so the menu button isn't nested inside an anchor.
        <NotebookActions
          id={notebook.id}
          title={notebook.title}
          className="absolute top-3 right-3 group-hover:-translate-y-1"
        />
      )}
    </div>
  );
}
