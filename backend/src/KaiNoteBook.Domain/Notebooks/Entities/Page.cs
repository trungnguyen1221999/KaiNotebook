using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Notebooks.Entities;

/// <summary>
/// One page (a fixed-size sheet) inside a notebook, ordered by
/// <see cref="Position"/>. Owns the elements placed on it — a page is the
/// natural consistency boundary for "add/move/delete an element", and they
/// cascade-delete together in the `pages` / `page_elements` tables.
/// </summary>
public sealed class Page : AuditableEntity
{
    private readonly List<Element> _elements = [];

    public Guid NotebookId { get; private set; }
    public int Position { get; private set; }
    public Template Template { get; private set; }

    public IReadOnlyCollection<Element> Elements => _elements.AsReadOnly();

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private Page() { }
#pragma warning restore CS8618

    // internal: only code inside the Domain project may call this — from outside
    // (Application, Infrastructure), the only way to create a Page is Notebook.AddPage.
    internal static Page Create(Guid notebookId, int position, Template template)
    {
        if (position < 0) throw new DomainException(NotebookErrors.PagePositionNegative);

        var now = DateTimeOffset.UtcNow;
        return new Page
        {
            Id = Guid.NewGuid(),
            NotebookId = notebookId,
            Position = position,
            Template = template,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    public void MoveTo(int position)
    {
        Position = position;
        Touch();
    }

    public void ChangeTemplate(Template template)
    {
        Template = template;
        Touch();
    }

    // The only way to add an Element from outside the Domain project — Element.Create is internal.
    public Element AddElement(string type, double x, double y, double width, double height, int zIndex, string dataJson)
    {
        var element = Element.Create(type, x, y, width, height, zIndex, dataJson);
        _elements.Add(element);
        Touch();
        return element;
    }

    public void RemoveElement(Guid elementId)
    {
        _elements.RemoveAll(e => e.Id == elementId);
        Touch();
    }
}
