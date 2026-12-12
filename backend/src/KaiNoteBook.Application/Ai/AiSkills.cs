using System.Text.Json;
using System.Text.RegularExpressions;

namespace KaiNoteBook.Application.Ai;

/// <summary>
/// Skills: focused playbooks the AI follows for a kind of work. Each is added to the system prompt when the request
/// calls for it, so the AI gets detailed guidance exactly when it needs it.
/// </summary>
public static partial class AiSkills
{
    private sealed record Skill(string Name, string Description, string Instructions);

    // Writing notes (as opposed to drawing them).
    [GeneratedRegex(@"\b(notes?|summar\w*|study|revision|revise|cheat ?sheet|explain|lesson|outline|key points|teach|ghi chu|tom tat|on tap|giai thich|bai hoc)\b", RegexOptions.IgnoreCase)]
    private static partial Regex NotesIntent();

    private static readonly Lazy<IReadOnlyList<Skill>> Skills = new(Load);

    private static IReadOnlyList<Skill> Load()
    {
        using var stream = typeof(AiSkills).Assembly.GetManifestResourceStream("agent-skills.json")
            ?? throw new InvalidOperationException("The embedded AI skills are missing.");
        return JsonSerializer.Deserialize<List<Skill>>(stream, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            ?? throw new InvalidOperationException("The embedded AI skills could not be read.");
    }

    // Which request each skill applies to. Skills named here are the ones generated from the frontend; any other file
    // skill is general advice for any drawing request.
    private static bool Applies(string name, bool write, string request) => name switch
    {
        "visual-diagrams" => DrawingIntent.WantsDiagram(request),
        "sketchnote-pages" => DrawingIntent.WantsSketchnote(request),
        "labeled-illustrations" => DrawingIntent.WantsIllustration(request),
        "handwritten-notes" => write && NotesIntent().IsMatch(DrawingIntent.Plain(request)) && !DrawingIntent.Wants(request),
        _ => DrawingIntent.Wants(request),
    };

    /// <summary>The skills that apply to this request, as prompt sections ("" when none do).</summary>
    public static string SectionsFor(bool write, string request)
    {
        var active = Skills.Value.Where(s => Applies(s.Name, write, request)).ToList();
        return active.Count == 0
            ? ""
            : string.Join("\n\n", active.Select(s => $"<skill name=\"{s.Name}\" description=\"{s.Description}\">\n{s.Instructions}\n</skill>"));
    }
}
