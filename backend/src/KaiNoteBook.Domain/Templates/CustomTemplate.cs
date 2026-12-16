using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Templates;

/// <summary>
/// A page template an admin made, stored in the backend and drawn by the frontend next to the built-in ones. It is only data (a
/// <see cref="TemplateSpec"/> of basic parts), so it can never run code. A notebook or page refers to it by id; editing it changes how
/// every page that uses it looks, and <see cref="Version"/> goes up so a cached copy is known to be out of date. A draft can't be chosen
/// by anyone; an unpublished one keeps working on the pages that already use it but is no longer offered.
/// </summary>
public sealed class CustomTemplate : AuditableEntity
{
    public const int MaxNameLength = 60;
    public const int MaxDescriptionLength = 120;
    private const int MaxEmojiLength = 16;

    /// <summary>The groups templates are listed under, the same as the built-in ones.</summary>
    public static readonly IReadOnlyList<string> Categories = ["basic", "planners", "creators", "learning", "developers"];

    public string Name { get; private set; } = "";
    public string Description { get; private set; } = "";
    public string Category { get; private set; } = "";

    /// <summary>The emoji on a notebook's cover badge.</summary>
    public string Emoji { get; private set; } = "";

    /// <summary>Starts at 1 and goes up each time the look changes.</summary>
    public int Version { get; private set; }

    /// <summary>Whether people can choose it. A new template is a draft.</summary>
    public bool Published { get; private set; }

    public TemplateSpec Spec { get; private set; } = TemplateSpec.Blank;

    /// <summary>The admin who made it; not a foreign key, so the template outlives the account.</summary>
    public Guid CreatedBy { get; private set; }

    /// <summary>For one of the templates the app started with (see <see cref="BuiltInTemplates"/>), its key; null for one an admin made. It can be changed and retired but never deleted.</summary>
    public string? BuiltInKey { get; private set; }

    public bool IsBuiltIn => BuiltInKey is not null;

    private CustomTemplate() { }

    public static CustomTemplate Create(string name, string? description, string category, string emoji, TemplateSpec spec, Guid createdBy)
    {
        var now = DateTimeOffset.UtcNow;
        var template = new CustomTemplate { Id = Guid.NewGuid(), Version = 1, CreatedBy = createdBy, CreatedAt = now, UpdatedAt = now };
        template.Describe(name, description, category, emoji);
        template.Spec = spec;
        return template;
    }

    /// <summary>One of the templates the app started with, offered from the start, under the id its key gives.</summary>
    public static CustomTemplate CreateBuiltIn(Template which, string name, string? description, string category, string emoji, TemplateSpec spec)
    {
        var now = DateTimeOffset.UtcNow;
        var template = new CustomTemplate
        {
            Id = BuiltInTemplates.IdOf(which), BuiltInKey = BuiltInTemplates.KeyOf(which), Version = 1, Published = true, CreatedBy = Guid.Empty, CreatedAt = now, UpdatedAt = now,
        };
        template.Describe(name, description, category, emoji);
        template.Spec = spec;
        return template;
    }

    /// <summary>Changes what it is called and how it looks. The version goes up only when the look changed.</summary>
    public void Update(string name, string? description, string category, string emoji, TemplateSpec spec)
    {
        Describe(name, description, category, emoji);
        if (!spec.Equals(Spec))
        {
            Spec = spec;
            Version++;
        }

        Touch();
    }

    public void Publish()
    {
        if (Published) return;
        Published = true;
        Touch();
    }

    public void Unpublish()
    {
        if (!Published) return;
        Published = false;
        Touch();
    }

    private void Describe(string name, string? description, string category, string emoji)
    {
        name = (name ?? "").Trim();
        if (name.Length == 0) throw new DomainException(TemplateErrors.NameRequired);
        if (name.Length > MaxNameLength) throw new DomainException(TemplateErrors.NameTooLong(MaxNameLength));

        description = (description ?? "").Trim();
        if (description.Length > MaxDescriptionLength) throw new DomainException(TemplateErrors.DescriptionTooLong(MaxDescriptionLength));

        category = (category ?? "").Trim().ToLowerInvariant();
        if (!Categories.Contains(category)) throw new DomainException(TemplateErrors.CategoryUnknown);

        emoji = (emoji ?? "").Trim();
        if (emoji.Length == 0 || emoji.Length > MaxEmojiLength || emoji.Any(char.IsControl)) throw new DomainException(TemplateErrors.EmojiRequired);

        Name = name;
        Description = description;
        Category = category;
        Emoji = emoji;
    }
}
