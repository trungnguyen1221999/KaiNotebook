using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>
/// Starts an admin demo: makes a throwaway account that can look around the admin site (emails and keys hidden) and make its own things, and
/// signs it in. <see cref="ClientKey"/> is the caller's network address, which limits how many demos one client can start.
/// </summary>
public sealed record SignInAsDemoAdminCommand(string ClientKey) : IRequest<Result<AuthResult>>;
