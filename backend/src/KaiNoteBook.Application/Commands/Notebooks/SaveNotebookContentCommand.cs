using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>One page's position/template, as the full desired order — sent only when it changed.</summary>
public sealed record PageOrder(Guid Id, int Position, Template Template, Guid? CustomTemplateId = null);

/// <summary>An element to create (new <see cref="Id"/>) or update (an id already on the page).</summary>
public sealed record ElementUpsert(Guid Id, Guid PageId, string Type, double X, double Y, double Width, double Height, int ZIndex, string DataJson);

/// <summary>
/// Applies a batch of workspace changes — page order, deleted pages, and
/// changed or deleted elements — in one transaction, so a reload never sees
/// half a save. The caller has already verified edit access.
/// </summary>
public sealed record SaveNotebookContentCommand(
    Guid NotebookId,
    Guid RequestingUserId,
    string? RequestingUserEmail,
    IReadOnlyList<PageOrder>? Pages,
    IReadOnlyList<Guid> DeletedPageIds,
    IReadOnlyList<ElementUpsert> Upserts,
    IReadOnlyList<Guid> DeletedElementIds) : IRequest<Result>;
