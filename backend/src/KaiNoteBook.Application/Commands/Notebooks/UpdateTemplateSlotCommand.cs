using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>
/// Records an edit to one printed area of a page's template — changed text, removed from the page, or dragged
/// elsewhere. With no <paramref name="Label"/>, not <paramref name="Hidden"/> and no offset the area returns to
/// the template's default. Only the owner or an editor may do this. Returns the page with all its template edits.
/// </summary>
public sealed record UpdateTemplateSlotCommand(
    Guid NotebookId,
    Guid PageId,
    Guid RequestingUserId,
    string? RequestingUserEmail,
    string Key,
    string? Label,
    bool Hidden,
    double OffsetX = 0,
    double OffsetY = 0) : IRequest<Result<PageDto>>;
