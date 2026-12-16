using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>Deletes the admin demo accounts that have lived their session, with the notebooks and templates they made. Returns how many were deleted.</summary>
public sealed record PurgeDemoAccountsCommand : IRequest<int>;
