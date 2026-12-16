using System.Security.Cryptography;
using System.Text;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Templates;

/// <summary>
/// The 15 templates the app started with are templates like any other, stored as data and kept apart only by a key (<c>cornell</c>,
/// <c>content-plan</c>) and an id worked out from it, so a page that was made with one before this existed finds it again.
/// </summary>
public static class BuiltInTemplates
{
    /// <summary>The key a built-in template goes by: the enum name in kebab case ("ContentPlan" is "content-plan"), which is also what the frontend calls it.</summary>
    public static string KeyOf(Template template) =>
        string.Concat(template.ToString().Select((c, i) => char.IsUpper(c) && i > 0 ? "-" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));

    /// <summary>The built-in template a key names, or null.</summary>
    public static Template? FromKey(string? key) => Enum.GetValues<Template>().Cast<Template?>().FirstOrDefault(t => KeyOf(t!.Value) == key);

    /// <summary>The same id on every machine for a given key, so the stored template and the pages that point at it always agree.</summary>
    public static Guid IdOf(string key) => new(SHA256.HashData(Encoding.UTF8.GetBytes($"kainotebook:built-in-template:{key}"))[..16]);

    public static Guid IdOf(Template template) => IdOf(KeyOf(template));
}
