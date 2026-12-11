using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Specifications.Notebooks;

/// <summary>Every page of a notebook, with elements included, ordered by position.</summary>
public sealed class PagesByNotebookSpecification : BaseSpecification<Page>
{
    public PagesByNotebookSpecification(Guid notebookId) : base(p => p.NotebookId == notebookId)
    {
        AddInclude(p => p.Elements);
        ApplyOrderBy(p => p.Position);
    }
}
