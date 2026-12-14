using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>
/// Signs in as a guest — reclaims the account for <see cref="ExistingGuestToken"/>
/// if it matches one (the client's localStorage token from a previous visit),
/// otherwise creates a brand new guest account. <see cref="ClientKey"/> is the caller's network address, which
/// limits how many new guests one client can create.
/// </summary>
public sealed record SignInAsGuestCommand(string? ExistingGuestToken, string ClientKey) : IRequest<Result<AuthResult>>;
