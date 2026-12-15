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
    private const int MaxSlots = 64;

    private readonly List<Element> _elements = [];
    private Dictionary<string, TemplateSlot> _slots = [];

    public Guid NotebookId { get; private set; }
    public int Position { get; private set; }
    public Template Template { get; private set; }

    /// <summary>The admin-made template this page uses instead of a built-in one; <see cref="Template"/> is then <see cref="ValueObjects.Template.Blank"/>.</summary>
    public Guid? CustomTemplateId { get; private set; }

    /// <summary>The paper as a choice, built-in or admin-made.</summary>
    public TemplateChoice Choice => TemplateChoice.Of(Template, CustomTemplateId);

    public IReadOnlyCollection<Element> Elements => _elements.AsReadOnly();

    /// <summary>The user's edits to the template's printed areas, by the template's own slot key (e.g. "ideas:2").</summary>
    public IReadOnlyDictionary<string, TemplateSlot> Slots => _slots;

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private Page() { }
#pragma warning restore CS8618

    // internal: only code inside the Domain project may call this — from outside
    // (Application, Infrastructure), the only way to create a Page is Notebook.AddPage.
    // `id` lets the caller use an id already known on the client (e.g. a page
    // created optimistically in the browser before it's ever synced).
    internal static Page Create(Guid notebookId, int position, TemplateChoice template, Guid? id = null)
    {
        if (position < 0) throw new DomainException(NotebookErrors.PagePositionNegative);

        var now = DateTimeOffset.UtcNow;
        return new Page
        {
            Id = id ?? Guid.NewGuid(),
            NotebookId = notebookId,
            Position = position,
            Template = template.Template,
            CustomTemplateId = template.CustomTemplateId,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    public void MoveTo(int position)
    {
        Position = position;
        Touch();
    }

    public void ChangeTemplate(TemplateChoice template)
    {
        if (template == Choice) return;
        Template = template.Template;
        CustomTemplateId = template.CustomTemplateId;
        // The edits belong to the old template's printed areas.
        _slots = [];
        Touch();
    }

    /// <summary>
    /// Records an edit to one of the template's printed areas. With no label, not hidden and not moved the area is
    /// back to the template's default, so nothing is kept for it.
    /// </summary>
    public void CustomizeSlot(string key, string? label, bool hidden, double offsetX = 0, double offsetY = 0)
    {
        if (string.IsNullOrEmpty(key) || key.Length > 40 || !key.All(c => char.IsAsciiLetterOrDigit(c) || c is ':' or '_' or '-'))
            throw new DomainException(NotebookErrors.SlotKeyInvalid);
        // The slot is checked first, so an invalid edit is refused whether or not it would have been kept.
        var slot = TemplateSlot.Create(label, hidden, offsetX, offsetY);

        if (slot.IsDefault)
        {
            _slots.Remove(key);
        }
        else
        {
            if (!_slots.ContainsKey(key) && _slots.Count >= MaxSlots) throw new DomainException(NotebookErrors.TooManySlots);
            _slots[key] = slot;
        }
        Touch();
    }

    // The only way to add an Element from outside the Domain project — Element.Create is internal.
    // `id` lets the caller use an id already known on the client (same reasoning as Page.Create).
    public Element AddElement(string type, double x, double y, double width, double height, int zIndex, string dataJson, Guid? id = null)
    {
        var element = Element.Create(type, x, y, width, height, zIndex, dataJson, id);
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
