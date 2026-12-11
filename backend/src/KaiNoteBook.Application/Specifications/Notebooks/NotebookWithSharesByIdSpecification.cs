using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Specifications.Notebooks;

/// <summary>A notebook by id, with its shares included — every access check needs them.</summary>
public sealed class NotebookWithSharesByIdSpecification : BaseSpecification<Notebook>
{
    public NotebookWithSharesByIdSpecification(Guid id) : base(n => n.Id == id)
    {
        AddInclude(n => n.Shares);
    }
}
