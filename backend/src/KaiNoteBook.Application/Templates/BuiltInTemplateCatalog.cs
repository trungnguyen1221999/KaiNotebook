using System.Text.Json;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Templates;

/// <summary>
/// The 15 templates the app started with, as data (see <see cref="BuiltInTemplates"/>). They are stored in the database the first time the app
/// starts and are edited and retired like any other template, so this is only what they look like to begin with; a stored template is never
/// overwritten by it.
/// </summary>
public static class BuiltInTemplateCatalog
{
    private sealed record Entry(string Key, string Name, string Description, string Category, string Emoji, TemplateSpecDto Spec);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly Lazy<IReadOnlyList<Entry>> Entries = new(Load);

    /// <summary>Every built-in template, each under the id its key gives, as new objects each time (they are changed and saved like any template, so they are never shared). Throws if the embedded data is wrong, since that is a mistake in the app itself.</summary>
    public static IReadOnlyList<CustomTemplate> All =>
    [
        .. Entries.Value.Select(e =>
        {
            var which = BuiltInTemplates.FromKey(e.Key) ?? throw new InvalidOperationException($"'{e.Key}' is not a built-in template.");
            return CustomTemplate.CreateBuiltIn(which, e.Name, e.Description, e.Category, e.Emoji, e.Spec.ToDomain());
        }),
    ];

    private static IReadOnlyList<Entry> Load()
    {
        using var stream = typeof(BuiltInTemplateCatalog).Assembly.GetManifestResourceStream("builtin-templates.json")
            ?? throw new InvalidOperationException("The embedded built-in templates are missing.");
        return JsonSerializer.Deserialize<List<Entry>>(stream, Json) ?? throw new InvalidOperationException("The embedded built-in templates could not be read.");
    }
}
