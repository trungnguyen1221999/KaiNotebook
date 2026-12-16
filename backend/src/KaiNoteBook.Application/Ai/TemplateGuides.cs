using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Ai;

/// <summary>What the AI is told about a page's paper: its name, how notes should be shaped to fit its printed sections, those sections (one per line) and the one a title goes to.</summary>
public sealed record PageGuide(string Key, string Name, string? Format, string Zones, string? TitleZone)
{
    /// <summary>A paper with no printed sections: nothing to shape notes for.</summary>
    public static PageGuide Plain(string key, string name) => new(key, name, null, "", null);
}

/// <summary>How the AI should shape notes for a page template, so they fit the printed sections of the paper. Made from the template's own data.</summary>
public static class TemplateGuides
{
    /// <summary>The key a template goes by in the prompt: its built-in key (<c>cornell</c>), or <c>custom:&lt;id&gt;</c> for one an admin made.</summary>
    public static string KeyOf(CustomTemplate template) => template.BuiltInKey ?? $"custom:{template.Id}";

    /// <summary>
    /// The template's sections as the AI sees them, with a note made from them unless the template has one. A template without sections is
    /// plain paper.
    /// </summary>
    public static PageGuide Describe(CustomTemplate template)
    {
        var key = KeyOf(template);
        var zones = template.Spec.Zones;
        if (zones.Count == 0) return PageGuide.Plain(key, template.Name);

        var list = string.Join("\n", zones.Select(z => $"- {z.Id} (\"{z.Label}\"): {z.Purpose}"));
        var title = template.Spec.TitleZone ?? (zones.FirstOrDefault(z => z.Kind == ZoneKind.Field) ?? zones[0]).Id;
        var format = template.Spec.Guidance
            ?? $"This page is the \"{template.Name}\" paper. Its printed sections are {string.Join(", ", zones.Select(z => $"\"{z.Label}\""))}. "
               + "Shape notes as a short sequence of paragraphs, \"-\" bullet lists and \"- [ ]\" checklists under an optional \"#\" title and \"##\" headings named exactly like the sections. "
               + "Rows and cards are small, so write one short line per row and a few words per card; avoid wide tables.";
        return new PageGuide(key, template.Name, format, list, title);
    }
}
