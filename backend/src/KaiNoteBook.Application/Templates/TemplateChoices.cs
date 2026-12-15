using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Templates;

/// <summary>Works out which paper a request asks for, and whether it may have it.</summary>
internal static class TemplateChoices
{
    /// <summary>
    /// The built-in template, or the admin-made one named by <paramref name="customTemplateId"/>. A custom template can be chosen when it exists and is
    /// published; one that was retired (unpublished) can still be kept by a notebook or page that already uses it (<paramref name="alreadyUses"/>), so
    /// saving a page that has it never fails.
    /// </summary>
    public static async Task<Result<TemplateChoice>> ResolveAsync(
        IRepository<CustomTemplate> templates, Template builtIn, Guid? customTemplateId, Func<Guid, bool> alreadyUses, CancellationToken cancellationToken)
    {
        if (customTemplateId is not { } id)
            return Enum.IsDefined(builtIn) ? Result.Success(TemplateChoice.BuiltIn(builtIn)) : Result.Failure<TemplateChoice>(TemplateApplicationErrors.NotAvailable);

        var template = await templates.FindByIdAsync(id, cancellationToken);
        if (template is null || (!template.Published && !alreadyUses(id))) return Result.Failure<TemplateChoice>(TemplateApplicationErrors.NotAvailable);

        return Result.Success(TemplateChoice.Custom(id));
    }
}
