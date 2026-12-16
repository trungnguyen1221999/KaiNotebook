using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Application.Specifications.Templates;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Templates;
using MediatR;

namespace KaiNoteBook.Application.Queries.Ai;

public sealed class ChatWithNotebookQueryHandler : IStreamRequestHandler<ChatWithNotebookQuery, AgentEvent>
{
    public const int MaxTurns = 60;
    public const int MaxTurnChars = 60_000;
    public const int MaxDocuments = 3;
    public const int MaxDocumentChars = 400_000;

    /// <summary>
    /// Most model turns per run; each turn may call several tools. The last turn has tools switched off, so a run always
    /// ends with an answer instead of stopping mid-way after a tool call.
    /// </summary>
    private const int MaxStepsWrite = 12;
    private const int MaxStepsChat = 6;

    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IAiClient _ai;
    private readonly SearchTools _search;
    private readonly AgentLoop _loop;
    private readonly TimeProvider _clock;
    private readonly EntitlementService _entitlements;

    public ChatWithNotebookQueryHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IRepository<CustomTemplate> templates, IAiClient ai, SearchTools search, TimeProvider clock, EntitlementService entitlements)
    {
        _notebooks = notebooks;
        _pages = pages;
        _templates = templates;
        _ai = ai;
        _search = search;
        _loop = new AgentLoop(ai, search);
        _clock = clock;
        _entitlements = entitlements;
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

        // Counted once the request is known to be valid, and given back if the model answers nothing at all.
        var reservation = await _entitlements.ReserveAiUseAsync(request.RequestingUserId, cancellationToken);
        if (reservation.IsFailure)
        {
            yield return AgentEvent.Failed(reservation.Error!);
            yield break;
        }

        // A request for a picture always gets one: the first step must draw. Illustrated notes get a whole sketchnote page,
        // and a picture of a physical thing's parts gets a labeled illustration, not boxes.
        var mustSketch = DrawingIntent.WantsSketchnote(ask);
        var mustIllustrate = !mustSketch && DrawingIntent.WantsIllustration(ask);
        var mustDraw = DrawingIntent.Wants(ask);
        var forced = mustSketch ? AgentTools.DrawSketchnote : mustIllustrate ? AgentTools.DrawIllustration : AgentTools.DrawDiagram;
        var forceExact = mustSketch || mustIllustrate;
        DrawingPlan? drawing = DrawingIntent.Wants(ask) ? new DrawingPlan(forced, forceExact) : null;

        var first = true;
        await foreach (var e in _loop.RunAsync(system, history, workspace, write, drawing, write ? MaxStepsWrite : MaxStepsChat, cancellationToken))
        {
            // A first event that is an error means the model never answered: that request doesn't use up an AI use.
            if (first && e.Type == AgentEvent.ErrorType) await reservation.Value.ReleaseAsync();
            first = false;
            yield return e;
        }
    }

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
        var template = (await _templates.ListAsync(new TemplatesByIdsSpecification([current.Choice.TemplateId]), cancellationToken)).FirstOrDefault();
        var context = NotebookContextFactory.Create(notebook, pages, current, template);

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
