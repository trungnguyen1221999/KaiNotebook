using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Ai;

/// <summary>Describes a notebook and the page the AI is working on, for the prompt.</summary>
public static class NotebookContextFactory
{
    /// <param name="template">The stored template the current page uses (an admin-made one, or the stored built-in one), whose printed sections go into the prompt; none means plain paper.</param>
    public static NotebookContext Create(Notebook notebook, IReadOnlyList<Page> pages, Page current, CustomTemplate? template = null) => new(
        notebook.Title,
        pages.ToList().IndexOf(current) + 1,
        pages.Count,
        current.Id,
        template is not null && template.Id == current.Choice.TemplateId
            ? TemplateGuides.Describe(template)
            : PageGuide.Plain(current.CustomTemplateId is not null ? $"custom:{current.CustomTemplateId}" : BuiltInTemplates.KeyOf(current.Template), current.Template.ToString()),
        PageDigest.Summarize(current.Elements),
        PageDigest.ElementsJson([.. current.Elements]),
        PageDigest.FreeAreas(current.Elements),
        [.. pages.Select((p, i) => (Number: i + 1, p.Id, p)).Where(x => x.Id != current.Id).Select(x => (x.Number, x.Id, PageDigest.SummarizeBriefly(x.p.Elements)))]);
}
