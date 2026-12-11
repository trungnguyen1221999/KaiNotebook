using System.Security.Claims;

namespace KaiNoteBook.Api.Authentication;

/// <summary>Reads the signed-in user's id/email out of the JWT claims ASP.NET Core attaches to every authorized request.</summary>
public static class CurrentUserExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? throw new InvalidOperationException("The request has no user id claim."));

    /// <summary>Null for a guest — they have no email.</summary>
    public static string? GetEmail(this ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.Email);
}
