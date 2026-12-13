using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Ai;

/// <summary>A request that must be answered with a drawing: which tool the first step is forced to call.</summary>
public sealed record DrawingPlan(string ForcedTool, bool ForceExact);

/// <summary>
/// The agent's turn-by-turn loop: asks the model, runs the tools it calls (page edits, drawings, searches), feeds the
/// results back and repeats, streaming what happens as <see cref="AgentEvent"/>s. Shared by the chat and by scheduled tasks.
/// </summary>
public sealed class AgentLoop
{
    // Room for a long answer plus the model's own thinking, which counts against it.
    private const int MaxTokens = 16_000;

    private readonly IAiClient _ai;
    private readonly SearchTools _search;

    public AgentLoop(IAiClient ai, SearchTools search)
    {
        _ai = ai;
        _search = search;
    }

    /// <summary>
    /// Runs up to <paramref name="maxSteps"/> model turns; each may call several tools. The last turn has tools switched
    /// off, so a run always ends with an answer instead of stopping mid-way after a tool call. With a
    /// <paramref name="drawing"/> plan the first turn must draw; without one the drawing tools are not offered.
    /// </summary>
    public async IAsyncEnumerable<AgentEvent> RunAsync(
        string system,
        List<AiChatMessage> history,
        AgentWorkspace workspace,
        bool write,
        DrawingPlan? drawing,
        int maxSteps,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        var mustDraw = drawing is not null;
        var searchTools = _search.Definitions();
        IReadOnlyList<AiToolDefinition> tools = [.. AgentTools.For(write, mustDraw), .. searchTools];

        for (var step = 0; step < maxSteps; step++)
        {
            AiToolChoice? choice = null;
            if (tools.Count > 0)
            {
                // The last step may not call tools, so the run ends with an answer.
                choice = step == maxSteps - 1 ? AiToolChoice.None
                    : step == 0 && drawing is not null ? (write && !drawing.ForceExact ? AiToolChoice.Required : AiToolChoice.Function(drawing.ForcedTool))
                    : AiToolChoice.Auto;
            }

            // Thinking can't be combined with a forced tool call.
            var turn = new AiChatRequest(system, history, MaxTokens, tools.Count > 0 ? tools : null, choice, Think: !mustDraw);

            var text = new StringBuilder();
            IReadOnlyList<AiToolCall> calls = [];
            await foreach (var item in _ai.StreamAsync(turn, cancellationToken))
            {
                if (item.IsFailure)
                {
                    yield return AgentEvent.Failed(item.Error!);
                    yield break;
                }

                switch (item.Value)
                {
                    case AiStreamItem.Text t:
                        text.Append(t.Value);
                        yield return AgentEvent.TextChunk(t.Value);
                        break;
                    case AiStreamItem.ToolStarted started:
                        yield return AgentEvent.ToolStep(started.Name, AgentTools.LabelOf(started.Name));
                        break;
                    case AiStreamItem.ToolCalls ready:
                        calls = ready.Calls;
                        break;
                }
            }

            if (calls.Count == 0) break;

            history.Add(AiChatMessage.Assistant(text.ToString(), calls));
            foreach (var call in calls)
            {
                var outcome = await RunToolAsync(call, searchTools, write, mustDraw, workspace, cancellationToken);
                if (outcome.Op is not null) yield return AgentEvent.Change(outcome.Op);
                history.Add(AiChatMessage.Tool(call.Id, (outcome.Ok ? outcome.Result! : new JsonObject { ["error"] = outcome.Error }).ToJsonString()));
            }

            // Keep paragraphs from separate steps apart in the streamed text.
            if (text.Length > 0 && text[^1] != '\n') yield return AgentEvent.TextChunk("\n\n");
        }

        yield return AgentEvent.Done();
    }

    private Task<ToolOutcome> RunToolAsync(
        AiToolCall call, IReadOnlyList<AiToolDefinition> searchTools, bool write, bool mustDraw, AgentWorkspace workspace, CancellationToken cancellationToken)
    {
        if (SearchTools.Names.Contains(call.Name))
        {
            return searchTools.Any(t => t.Name == call.Name)
                ? _search.RunAsync(call.Name, call.ArgumentsJson, cancellationToken)
                : Task.FromResult(ToolOutcome.Failure("That search isn't available."));
        }

        var allowed = (write || AgentTools.Drawing.Contains(call.Name)) && (mustDraw || !AgentTools.Drawing.Contains(call.Name));
        return Task.FromResult(allowed ? workspace.Run(call.Name, call.ArgumentsJson) : ToolOutcome.Failure(NotAllowed(call.Name)));
    }

    private static string NotAllowed(string tool) => AgentTools.Drawing.Contains(tool)
        ? "Drawing is only available when the user asks for a diagram or drawing. Answer in text."
        : "Only the drawing and search tools are available in chat mode.";
}
