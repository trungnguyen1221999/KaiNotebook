using System.Text.Json.Nodes;
using Jint;
using Jint.Native;

namespace KaiNoteBook.Application.Drawing;

/// <summary>
/// Draws what the AI describes: turns a diagram, labeled illustration or illustrated-notes spec into the hand-drawn pen
/// strokes and text elements that go on a page. The drawing code is the frontend's own (bundled into one script by
/// <c>npm run build:drawing</c> and embedded here), run with Jint, so the browser and the backend draw the same thing
/// and there is one implementation to keep.
/// </summary>
public static class DrawingEngine
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(20);
    private const long MemoryLimit = 256L * 1024 * 1024;

    private static readonly Lazy<Prepared<Acornima.Ast.Script>> Bundle = new(Load);

    private static Prepared<Acornima.Ast.Script> Load()
    {
        using var stream = typeof(DrawingEngine).Assembly.GetManifestResourceStream("drawing-engine.js")
            ?? throw new InvalidOperationException("The embedded drawing engine is missing.");
        using var reader = new StreamReader(stream);
        return Engine.PrepareScript(reader.ReadToEnd(), "drawing-engine.js");
    }

    /// <summary>A diagram (flow, mind map, cycle, timeline, grid); null when the spec has nothing to draw.</summary>
    public static BuiltDrawing? Diagram(JsonNode spec, string seed) => Drawing("diagram", spec, seed);

    /// <summary>A labeled picture of a physical thing drawn from SVG paths; null when the spec has nothing to draw.</summary>
    public static BuiltDrawing? Illustration(JsonNode spec, string seed) => Drawing("illustration", spec, seed);

    /// <summary>A page of illustrated notes, as rows of panels that are each placed whole; null when the spec has nothing to draw.</summary>
    public static IReadOnlyList<IReadOnlyList<DrawnElement>>? Sketchnote(JsonNode spec, string seed)
    {
        if (Run("sketchnote", spec, seed) is not { } result) return null;
        return [.. (result["rows"] as JsonArray ?? []).Select(row => Elements(row as JsonArray))];
    }

    private static BuiltDrawing? Drawing(string kind, JsonNode spec, string seed)
    {
        if (Run(kind, spec, seed) is not { } result) return null;
        var variants = (result["variants"] as JsonArray ?? []).Select(v => Elements(v as JsonArray)).ToList();
        return variants.Count == 0 ? null : new BuiltDrawing(variants, Elements(result["trailing"] as JsonArray));
    }

    private static JsonObject? Run(string kind, JsonNode spec, string seed)
    {
        using var engine = new Engine(options => options.Strict().TimeoutInterval(Timeout).LimitMemory(MemoryLimit));
        engine.Execute(Bundle.Value);
        engine.SetValue("drawingKind", kind);
        engine.SetValue("drawingSpec", spec.ToJsonString());
        engine.SetValue("drawingSeed", seed);

        var json = engine.Evaluate("DrawingEngine.build(drawingKind, drawingSpec, drawingSeed)").AsString();
        return JsonNode.Parse(json) as JsonObject;
    }

    private static List<DrawnElement> Elements(JsonArray? array)
    {
        var elements = new List<DrawnElement>();
        foreach (var node in array ?? [])
        {
            if (node is not JsonObject el || !Guid.TryParse((string?)el["id"], out var id) || (string?)el["type"] is not { } type || el["data"] is not JsonObject data) continue;
            elements.Add(new DrawnElement(
                id,
                type,
                (double?)el["x"] ?? 0,
                (double?)el["y"] ?? 0,
                (double?)el["w"] ?? 0,
                (double?)el["h"] ?? 0,
                (int?)el["z"] ?? 0,
                (JsonObject)data.DeepClone()));
        }

        return elements;
    }
}
