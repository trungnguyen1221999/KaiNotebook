using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Domain.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Samples;

/// <summary>
/// The sample notebooks the app provides, as data: made by `npm run build:sample` (in frontend/) and embedded in the app. They are stored the first
/// time the app starts (and again if their content changes), owned by the system account, and can be opened by anyone signed in but not changed.
/// </summary>
public static class SampleCatalog
{
    private sealed record ElementSpec(Guid Id, string Type, double X, double Y, double W, double H, int Z, JsonNode Data);

    private sealed record PageSpec(Guid Id, string Template, List<ElementSpec> Elements);

    private sealed record Spec(Guid Id, int Order, string Key, string Art, string Title, string Emoji, string Cover, List<PageSpec> Pages);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly Lazy<IReadOnlyList<Spec>> Specs = new(Load);

    /// <summary>The name of the drawing the app shows as a sample's cover, by notebook id; the screens know how to draw each one. Null for a notebook that is not a sample.</summary>
    public static string? ArtOf(Guid id) => Specs.Value.FirstOrDefault(s => s.Id == id)?.Art;

    /// <summary>The ids of the sample notebooks, in the order they are shown.</summary>
    public static IReadOnlyList<Guid> Ids => [.. Specs.Value.Select(s => s.Id)];

    /// <summary>A sample notebook with the pages (and their elements) it holds; pages are their own aggregate, so they are kept next to it.</summary>
    public sealed record Sample(Notebook Notebook, IReadOnlyList<Page> Pages)
    {
        public string Fingerprint() => SampleCatalog.Fingerprint(Notebook, Pages);
    }

    /// <summary>Every sample notebook with its pages and elements, as new objects each time. Throws if the embedded data is wrong, since that is a mistake in the app itself.</summary>
    public static IReadOnlyList<Sample> All => [.. Specs.Value.Select(Build)];

    /// <summary>
    /// A short code for everything that makes up a notebook's content (its title, cover, pages and each element), the same for a stored notebook and a freshly
    /// built one with the same content. The stored element data can come back with its keys in another order, so it is compared as sorted JSON.
    /// </summary>
    public static string Fingerprint(Notebook notebook, IEnumerable<Page> pages)
    {
        var text = new StringBuilder();
        text.Append(notebook.Id).Append('|').Append(notebook.Title).Append('|').Append(notebook.Emoji).Append('|').Append(notebook.Cover.Preset);
        foreach (var page in pages.OrderBy(p => p.Position))
        {
            text.Append("\npage|").Append(page.Id).Append('|').Append(page.Position).Append('|').Append(page.Choice.TemplateId);
            foreach (var e in page.Elements.OrderBy(e => e.Id))
            {
                text.Append("\nel|").Append(e.Id).Append('|').Append(e.Type)
                    .Append('|').Append(e.X.ToString("R", System.Globalization.CultureInfo.InvariantCulture))
                    .Append('|').Append(e.Y.ToString("R", System.Globalization.CultureInfo.InvariantCulture))
                    .Append('|').Append(e.Width.ToString("R", System.Globalization.CultureInfo.InvariantCulture))
                    .Append('|').Append(e.Height.ToString("R", System.Globalization.CultureInfo.InvariantCulture))
                    .Append('|').Append(e.ZIndex)
                    .Append('|').Append(Canonical(e.DataJson));
            }
        }

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    private static Sample Build(Spec spec)
    {
        var preset = Enum.Parse<CoverPreset>(spec.Cover);
        var notebook = Notebook.CreateSample(spec.Id, spec.Title, spec.Emoji, Cover.Create(preset));
        var pages = new List<Page>();
        for (var position = 0; position < spec.Pages.Count; position++)
        {
            var pageSpec = spec.Pages[position];
            var template = TemplateChoice.BuiltIn(Enum.Parse<Template>(pageSpec.Template));
            var page = notebook.AddPage(position, template, pageSpec.Id);
            pages.Add(page);
            foreach (var e in pageSpec.Elements)
            {
                page.AddElement(e.Type, e.X, e.Y, e.W, e.H, e.Z, e.Data.ToJsonString(), e.Id);
            }
        }

        return new Sample(notebook, pages);
    }

    private static string Canonical(string json)
    {
        try
        {
            return Sort(JsonNode.Parse(json))?.ToJsonString() ?? "null";
        }
        catch (JsonException)
        {
            return json;
        }
    }

    private static JsonNode? Sort(JsonNode? node) => node switch
    {
        JsonObject o => new JsonObject(o.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Sort(p.Value)))),
        JsonArray a => new JsonArray(a.Select(Sort).ToArray()),
        _ => node?.DeepClone(),
    };

    private static IReadOnlyList<Spec> Load()
    {
        var assembly = typeof(SampleCatalog).Assembly;
        var specs = new List<Spec>();
        foreach (var name in assembly.GetManifestResourceNames().Where(n => n.StartsWith("samples/", StringComparison.Ordinal) && n.EndsWith(".json", StringComparison.Ordinal)))
        {
            using var stream = assembly.GetManifestResourceStream(name)!;
            specs.Add(JsonSerializer.Deserialize<Spec>(stream, Json) ?? throw new InvalidOperationException($"The embedded sample '{name}' could not be read."));
        }

        return [.. specs.OrderBy(s => s.Order)];
    }
}
