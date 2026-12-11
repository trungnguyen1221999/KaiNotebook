using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>
/// Gives people access by email. Re-inviting someone already on the notebook
/// just updates their role (no duplicate invite email); everyone else gets a
/// new <see cref="Domain.Notebooks.Events.NotebookShareCreatedEvent"/> (an invite email). Only the owner may invite.
/// </summary>
public sealed record InviteByEmailCommand(
    Guid NotebookId,
    Guid RequestingUserId,
    string RequestingUserEmail,
    IReadOnlyList<string> Emails,
    ShareRole Role,
    bool Notify = true,
    string? Message = null) : IRequest<Result<int>>;
