using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Application.Ai;

/// <summary>The tools the AI can use on a notebook page: writing elements, adding pages and drawing.</summary>
public static class AgentTools
{
    public const string AddElement = "add_element";
    public const string UpdateElement = "update_element";
    public const string DeleteElement = "delete_element";
    public const string CreatePage = "create_page";
    public const string DrawDiagram = "draw_diagram";
    public const string DrawIllustration = "draw_illustration";
    public const string DrawSketchnote = "draw_sketchnote";

    /// <summary>The drawing tools. Offered only when the user asks for a drawing.</summary>
    public static readonly IReadOnlySet<string> Drawing = new HashSet<string> { DrawDiagram, DrawSketchnote, DrawIllustration };

    private static readonly Dictionary<string, string> Labels = new()
    {
        [AddElement] = "Adding to the page",
        [UpdateElement] = "Updating an element",
        [DeleteElement] = "Removing an element",
        [CreatePage] = "Creating a page",
        [DrawDiagram] = "Sketching a diagram",
        [DrawSketchnote] = "Drawing illustrated notes",
        [DrawIllustration] = "Sketching an illustration",
    };

    private static readonly Lazy<IReadOnlyList<AiToolDefinition>> Definitions = new(Load);

    private static IReadOnlyList<AiToolDefinition> Load()
    {
        using var stream = typeof(AgentTools).Assembly.GetManifestResourceStream("agent-tools.json")
            ?? throw new InvalidOperationException("The embedded AI tools are missing.");
        var tools = JsonNode.Parse(stream) as JsonArray ?? throw new InvalidOperationException("The embedded AI tools could not be read.");
        return [.. tools.OfType<JsonObject>().Select(t => new AiToolDefinition(
            t["name"]!.GetValue<string>(),
            t["description"]!.GetValue<string>(),
            t["parameters"]!.ToJsonString(new JsonSerializerOptions { WriteIndented = false })))];
    }

    /// <summary>What the AI is shown while a tool runs.</summary>
    public static string LabelOf(string name) =>
        Labels.TryGetValue(name, out var label) ? label : SearchTools.Names.Contains(name) ? SearchTools.LabelOf(name) : name;

    /// <summary>
    /// The tools for a request. Write mode can change the page; chat mode can only draw. Drawing tools are left out unless
    /// <paramref name="wantsDrawing"/>, so an ordinary question is answered in text.
    /// </summary>
    public static IReadOnlyList<AiToolDefinition> For(bool write, bool wantsDrawing) =>
        [.. Definitions.Value.Where(t => (write || Drawing.Contains(t.Name)) && (wantsDrawing || !Drawing.Contains(t.Name)))];
}
