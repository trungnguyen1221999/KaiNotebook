using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>The signed-in user's own account, as the Settings pages show it.</summary>
public sealed record MeDto(
    Guid Id,
    AccountType AccountType,
    string? Name,
    string? Email,
    string? AvatarUrl,
    DateTimeOffset CreatedAt,
    bool NotifyOnShare,
    bool NotifyOnTaskRun,
    bool IsAdmin,
    bool IsDemo)
{
    public static MeDto From(User user) => new(
        user.Id,
        user.AccountType,
        user.Name,
        user.Email?.Value,
        user.AvatarUrl,
        user.CreatedAt,
        user.NotifyOnShare,
        user.NotifyOnTaskRun,
        user.Role is Role.Admin or Role.DemoAdmin,
        user.IsDemo);
}
