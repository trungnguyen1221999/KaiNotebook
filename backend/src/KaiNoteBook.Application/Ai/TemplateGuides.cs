using System.Text.Json;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Ai;

/// <summary>How the AI should shape notes for each page template, so they fit the printed sections of the paper.</summary>
public static class TemplateGuides
{
    private sealed record Entry(string Name, bool HasZones, string Format, string Zones, string? TitleZone);

    private static readonly Lazy<Dictionary<string, Entry>> Entries = new(Load);

    private static Dictionary<string, Entry> Load()
    {
        using var stream = typeof(TemplateGuides).Assembly.GetManifestResourceStream("template-guides.json")
            ?? throw new InvalidOperationException("The embedded template guides are missing.");
        return JsonSerializer.Deserialize<Dictionary<string, Entry>>(stream, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            ?? throw new InvalidOperationException("The embedded template guides could not be read.");
    }

    /// <summary>The frontend's key for a template ("content-plan"), from the backend's enum name ("ContentPlan").</summary>
    public static string KeyOf(Template template) =>
        string.Concat(template.ToString().Select((c, i) => char.IsUpper(c) && i > 0 ? "-" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));

    /// <summary>
    /// The template's display name and, when it has printed sections, how notes should be shaped to fit them, the sections
    /// the AI can write into (one per line) and the one a page title goes to.
    /// </summary>
    public static (string Name, string? Format, string Zones, string? TitleZone) Describe(Template template)
    {
        if (!Entries.Value.TryGetValue(KeyOf(template), out var entry)) return (template.ToString(), null, "", null);
        return entry.HasZones ? (entry.Name, entry.Format, entry.Zones, entry.TitleZone) : (entry.Name, null, "", null);
    }
}
