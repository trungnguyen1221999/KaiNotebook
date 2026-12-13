using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>
/// Permanently deletes the caller's account and everything they own: notebooks (with their files),
/// scheduled tasks and runs, and their place on notebooks others shared with them. This cannot be undone.
/// </summary>
public sealed record DeleteAccountCommand(Guid UserId) : IRequest<Result>;
