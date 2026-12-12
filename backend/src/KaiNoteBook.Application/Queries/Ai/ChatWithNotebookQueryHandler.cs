using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Ai;

public sealed class ChatWithNotebookQueryHandler : IStreamRequestHandler<ChatWithNotebookQuery, AgentEvent>
{
    public const int MaxTurns = 60;
    public const int MaxTurnChars = 60_000;
    public const int MaxDocuments = 3;
    public const int MaxDocumentChars = 400_000;

    // Room for a long answer plus the model's own thinking, which counts against it.
    private const int MaxTokens = 16_000;

    /// <summary>
    /// Most model turns per run; each turn may call several tools. The last turn has tools switched off, so a run always
    /// ends with an answer instead of stopping mid-way after a tool call.
    /// </summary>
    private const int MaxStepsWrite = 12;
    private const int MaxStepsChat = 6;

    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IAiClient _ai;
    private readonly SearchTools _search;
    private readonly TimeProvider _clock;

    public ChatWithNotebookQueryHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IAiClient ai, SearchTools search, TimeProvider clock)
    {
        _notebooks = notebooks;
        _pages = pages;
        _ai = ai;
        _search = search;
        _clock = clock;
    }

    private sealed record Prepared(string System, List<AiChatMessage> History, AgentWorkspace Workspace, bool Write, string Request);

    /// <summary>
    /// Streams the reply and the changes it makes. A problem found before the model is asked (no access, bad input, not
    /// set up) is a single <see cref="AgentEvent.ErrorType"/> event, so the caller can still answer it with a proper status code.
    /// </summary>
    public async IAsyncEnumerable<AgentEvent> Handle(ChatWithNotebookQuery request, [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        var prepared = await PrepareAsync(request, cancellationToken);
        if (prepared.IsFailure)
        {
            yield return AgentEvent.Failed(prepared.Error!);
            yield break;
        }

        var (system, history, workspace, write, ask) = prepared.Value;

        // A request for a picture always gets one: the first step must draw. Illustrated notes get a whole sketchnote page,
        // and a picture of a physical thing's parts gets a labeled illustration, not boxes.
        var mustSketch = DrawingIntent.WantsSketchnote(ask);
        var mustIllustrate = !mustSketch && DrawingIntent.WantsIllustration(ask);
        var mustDraw = DrawingIntent.Wants(ask);
        var forced = mustSketch ? AgentTools.DrawSketchnote : mustIllustrate ? AgentTools.DrawIllustration : AgentTools.DrawDiagram;
        var forceExact = mustSketch || mustIllustrate;
        var searchTools = _search.Definitions();
        IReadOnlyList<AiToolDefinition> tools = [.. AgentTools.For(write, mustDraw), .. searchTools];
        var maxSteps = write ? MaxStepsWrite : MaxStepsChat;

        for (var step = 0; step < maxSteps; step++)
        {
            AiToolChoice? choice = null;
            if (tools.Count > 0)
            {
                // The last step may not call tools, so the run ends with an answer.
                choice = step == maxSteps - 1 ? AiToolChoice.None
                    : step == 0 && mustDraw ? (write && !forceExact ? AiToolChoice.Required : AiToolChoice.Function(forced))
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

    private async Task<Result<Prepared>> PrepareAsync(ChatWithNotebookQuery request, CancellationToken cancellationToken)
    {
        if (!_ai.IsConfigured) return Result.Failure<Prepared>(AiErrors.NotConfigured);
        if (!IsValid(request)) return Result.Failure<Prepared>(AiErrors.ChatInvalid);

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null || NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail) is null)
            return Result.Failure<Prepared>(NotebookApplicationErrors.NotFound);

        var pages = await _pages.ListAsync(new PagesByNotebookSpecification(notebook.Id), cancellationToken);
        var current = pages.FirstOrDefault(p => p.Id == request.PageId);
        if (current is null) return Result.Failure<Prepared>(NotebookApplicationErrors.PageNotFound);

        var write = request.Mode == "write";
        var ask = request.Turns[^1].Content;
        var context = new NotebookContext(
            notebook.Title,
            pages.ToList().IndexOf(current) + 1,
            pages.Count,
            current.Id,
            current.Template,
            PageDigest.Summarize(current.Elements),
            PageDigest.ElementsJson([.. current.Elements]),
            PageDigest.FreeAreas(current.Elements),
            [.. pages.Select((p, i) => (Number: i + 1, p.Id, p)).Where(x => x.Id != current.Id).Select(x => (x.Number, x.Id, PageDigest.SummarizeBriefly(x.p.Elements)))]);

        var system = ChatPrompt.Build(context, request.Documents, write, ask, _clock.GetUtcNow(), _search.Definitions().Count > 0);
        var history = request.Turns
            .Select(t => t.FromUser ? AiChatMessage.User(WithSelection(t), t.Images) : AiChatMessage.Assistant(t.Content))
            .ToList();
        var workspace = new AgentWorkspace(current.Id, current.Elements, pages.Select(p => p.Id));
        return Result.Success(new Prepared(system, history, workspace, write, ask));
    }

    // Everything here is forwarded to a third party, so it is bounded, and the images must really be images.
    private static bool IsValid(ChatWithNotebookQuery request) =>
        request.Mode is "chat" or "write"
        && request.Turns.Count is > 0 and <= MaxTurns
        && request.Turns[^1].FromUser
        && request.Turns.All(t => t.Content.Length <= MaxTurnChars && (t.SelectionText?.Length ?? 0) <= ExplainSelectionQueryHandler.MaxSelectionChars)
        && request.Turns.Sum(t => t.Images.Count) <= ExplainSelectionQueryHandler.MaxImages
        && request.Turns.SelectMany(t => t.Images).All(ExplainSelectionQueryHandler.IsImageDataUrl)
        && request.Documents.Count <= MaxDocuments
        && request.Documents.All(d => d.Name.Length <= ExplainSelectionQueryHandler.MaxNameChars && d.Text.Length <= MaxDocumentChars);

    /// <summary>A user message with the content they selected on the page: its text, and a note when images came with it.</summary>
    private static string WithSelection(ChatTurn turn)
    {
        if (turn.SelectionText is null) return turn.Content;
        var attached = turn.Images.Count == 0 ? "" : $"\n({turn.Images.Count} image{(turn.Images.Count == 1 ? "" : "s")} of the selection attached.)";
        return $"<selection>\n{turn.SelectionText}{attached}\n</selection>\n\n{turn.Content}";
    }
}
