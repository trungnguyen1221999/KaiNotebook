using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;

namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// Which paper a notebook or a page uses: one of the built-in <see cref="Template"/>s, or a template an admin made (by its id). A value
/// object made through <see cref="BuiltIn"/> or <see cref="Custom"/>. For a custom one <see cref="Template"/> is <see cref="Template.Blank"/>,
/// so code that only knows the built-in ones (the AI's page guides, for example) sees a page with no printed sections.
/// </summary>
public sealed record TemplateChoice
{
    /// <summary>The built-in template; <see cref="Template.Blank"/> when a custom one is chosen.</summary>
    public Template Template { get; }

    /// <summary>The id of the admin-made template, or null for a built-in one.</summary>
    public Guid? CustomTemplateId { get; }

    public bool IsCustom => CustomTemplateId is not null;

    /// <summary>The id of the stored template this names: the admin-made one, or the one the built-in template is stored as (see <see cref="Templates.BuiltInTemplates"/>).</summary>
    public Guid TemplateId => CustomTemplateId ?? Templates.BuiltInTemplates.IdOf(Template);

    // Private: every TemplateChoice must go through BuiltIn or Custom, so an invalid one can never exist.
    private TemplateChoice(Template template, Guid? customTemplateId)
    {
        Template = template;
        CustomTemplateId = customTemplateId;
    }

    public static TemplateChoice BuiltIn(Template template)
    {
        if (!Enum.IsDefined(template)) throw new DomainException(NotebookErrors.TemplateUnknown);
        return new TemplateChoice(template, null);
    }

    public static TemplateChoice Custom(Guid customTemplateId)
    {
        if (customTemplateId == Guid.Empty) throw new DomainException(NotebookErrors.TemplateUnknown);
        return new TemplateChoice(Template.Blank, customTemplateId);
    }

    /// <summary>A built-in template is a choice, so existing code that names one keeps working.</summary>
    public static implicit operator TemplateChoice(Template template) => BuiltIn(template);

    /// <summary>Either one of the two: a custom template if <paramref name="customTemplateId"/> is given, otherwise the built-in one.</summary>
    public static TemplateChoice Of(Template template, Guid? customTemplateId) => customTemplateId is { } id ? Custom(id) : BuiltIn(template);
}
