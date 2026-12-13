using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Ai;

/// <summary>Describes a notebook and the page the AI is working on, for the prompt.</summary>
public static class NotebookContextFactory
{
    public static NotebookContext Create(Notebook notebook, IReadOnlyList<Page> pages, Page current) => new(
        notebook.Title,
        pages.ToList().IndexOf(current) + 1,
        pages.Count,
        current.Id,
        current.Template,
        PageDigest.Summarize(current.Elements),
        PageDigest.ElementsJson([.. current.Elements]),
        PageDigest.FreeAreas(current.Elements),
        [.. pages.Select((p, i) => (Number: i + 1, p.Id, p)).Where(x => x.Id != current.Id).Select(x => (x.Number, x.Id, PageDigest.SummarizeBriefly(x.p.Elements)))]);
}
