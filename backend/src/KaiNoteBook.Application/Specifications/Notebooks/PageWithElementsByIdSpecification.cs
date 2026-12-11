using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Specifications.Notebooks;

/// <summary>A page by id, with its elements included.</summary>
public sealed class PageWithElementsByIdSpecification : BaseSpecification<Page>
{
    public PageWithElementsByIdSpecification(Guid id) : base(p => p.Id == id)
    {
        AddInclude(p => p.Elements);
    }
}
