import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { notebooks, pageElements, pages } from "@/db";
import { assertNotebookQuota } from "@/lib/billing/service";
import { registerNotebook, type Store } from "@/lib/data/store";
import { COVER_KEYS, type NotebookCover } from "@/lib/notebooks/covers";
import type { saveSchema } from "@/lib/notebooks/elements";
import { PAGE_TEMPLATES, type PageTemplate } from "@/lib/notebooks/templates";
import type { z } from "zod";

/**
 * Notebook writes without a request: used by the save action (after it checks
 * the signed-in user) and by agents acting for a user (scheduled runs, the
 * dashboard assistant), which check ownership themselves.
 *
 * Every write goes to `store`: the notebook owner's backend (lib/data/store.ts),
 * resolved by the caller in "write" mode.
 */

type SaveData = z.output<typeof saveSchema>;

/**
 * Applies a batch of workspace changes: the page order (when it changed),
 * deleted pages, and changed or deleted elements. Runs in one transaction so a
 * reload never sees half a save. The caller has verified the notebook's owner.
 */
export async function writeNotebookChanges(store: Store, { notebookId, pages: pageList, deletedPageIds, upserts, deletedElementIds }: SaveData) {
  await store.db.transaction(async (tx) => {
    const ownPages = () => tx.select({ id: pages.id }).from(pages).where(eq(pages.notebookId, notebookId));

    if (deletedPageIds.length) {
      await tx.delete(pages).where(and(eq(pages.notebookId, notebookId), inArray(pages.id, deletedPageIds)));
    }

    if (pageList) {
      await tx
        .insert(pages)
        .values(pageList.map((p, i) => ({ id: p.id, notebookId, position: i, template: p.template })))
        .onConflictDoUpdate({
          target: pages.id,
          set: { position: sql`excluded.position`, template: sql`excluded.template`, updatedAt: new Date() },
          // Never take over a page id that belongs to another notebook.
          setWhere: eq(pages.notebookId, notebookId),
        });
    }

    if (deletedElementIds.length) {
      await tx
        .delete(pageElements)
        .where(and(inArray(pageElements.id, deletedElementIds), inArray(pageElements.pageId, ownPages())));
    }

    if (upserts.length) {
      const owned = new Set((await ownPages()).map((p) => p.id));
      const rows = upserts.filter((el) => owned.has(el.pageId));
      // Large runs (a sketchnote is hundreds of strokes) go in chunks to stay under the parameter limit.
      for (let i = 0; i < rows.length; i += 500) {
        await tx
          .insert(pageElements)
          .values(rows.slice(i, i + 500))
          .onConflictDoUpdate({
            target: pageElements.id,
            set: {
              pageId: sql`excluded.page_id`,
              type: sql`excluded.type`,
              x: sql`excluded.x`,
              y: sql`excluded.y`,
              w: sql`excluded.w`,
              h: sql`excluded.h`,
              z: sql`excluded.z`,
              data: sql`excluded.data`,
              updatedAt: new Date(),
            },
            // Only update elements already on this notebook's pages.
            setWhere: inArray(pageElements.pageId, ownPages()),
          });
      }
    }

    await tx.update(notebooks).set({ updatedAt: new Date() }).where(eq(notebooks.id, notebookId));
  });
}

/**
 * Creates a notebook with its first page for the store's owner; returns the new
 * row's basics. Throws `LimitError` when the owner's plan has no room for it.
 */
export async function insertNotebook(
  store: Store,
  input: { title: string; template: PageTemplate; cover?: NotebookCover; coverImageKey?: string | null },
) {
  const { db, ownerId: userId } = store;
  const cover = input.cover ?? COVER_KEYS[Math.floor(Math.random() * COVER_KEYS.length)];
  const emoji = PAGE_TEMPLATES[input.template].emoji;
  const row = await db.transaction(async (tx) => {
    // Plan limits apply to notebooks on the platform; a user's own backend has none.
    if (!store.own) await assertNotebookQuota(tx, userId);
    const [created] = await tx
      .insert(notebooks)
      .values({ userId, title: input.title.slice(0, 80), cover, coverImageKey: input.coverImageKey ?? null, template: input.template, emoji })
      .returning({ id: notebooks.id, title: notebooks.title, emoji: notebooks.emoji, cover: notebooks.cover });
    await tx.insert(pages).values({ notebookId: created.id, position: 0, template: input.template });
    return created;
  });
  await registerNotebook(store, row.id);
  return row;
}
