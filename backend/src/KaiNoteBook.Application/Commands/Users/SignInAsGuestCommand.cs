using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>
/// Signs in as a guest — reclaims the account for <see cref="ExistingGuestToken"/>
/// if it matches one (the client's localStorage token from a previous visit),
/// otherwise creates a brand new guest account.
/// </summary>
public sealed record SignInAsGuestCommand(string? ExistingGuestToken) : IRequest<AuthResult>;
