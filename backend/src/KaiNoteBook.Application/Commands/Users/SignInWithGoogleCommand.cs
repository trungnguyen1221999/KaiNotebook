using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>
/// Signs in with a Google account — finds the existing user by <c>GoogleId</c>,
/// upgrades a guest (if <see cref="GuestToken"/> matches one) to Google, or
/// creates a brand new account. Promotes to Admin if the email is configured as one.
/// </summary>
public sealed record SignInWithGoogleCommand(
    string GoogleId,
    string Email,
    string? Name,
    string? AvatarUrl,
    string? GuestToken) : IRequest<AuthResult>;
