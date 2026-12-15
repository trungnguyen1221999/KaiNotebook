using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Specifications.Templates;

/// <summary>The templates people can choose, ordered by name.</summary>
public sealed class PublishedTemplatesSpecification : BaseSpecification<CustomTemplate>
{
    public PublishedTemplatesSpecification() : base(t => t.Published)
    {
        ApplyOrderBy(t => t.Name);
    }
}

/// <summary>Every template, drafts and retired ones included, newest change first, for the admin's list.</summary>
public sealed class AllTemplatesSpecification : BaseSpecification<CustomTemplate>
{
    public AllTemplatesSpecification() : base()
    {
        ApplyOrderByDescending(t => t.UpdatedAt);
    }
}

/// <summary>Templates by id, whether or not they are still offered (a page keeps drawing one that was retired).</summary>
public sealed class TemplatesByIdsSpecification : BaseSpecification<CustomTemplate>
{
    public TemplatesByIdsSpecification(IReadOnlyCollection<Guid> ids) : base(t => ids.Contains(t.Id))
    {
    }
}
