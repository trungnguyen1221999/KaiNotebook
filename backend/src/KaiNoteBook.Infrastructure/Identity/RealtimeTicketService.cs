using System.Security.Cryptography;
using System.Text;
using KaiNoteBook.Application.Common.Interfaces;
using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Infrastructure.Identity;

/// <summary>
/// Realtime tickets: <c>userId.expiryUnixSeconds.signature</c>, signed with HMAC-SHA256 under a key derived from
/// <see cref="AppSettings.Jwt.Secret"/> so it can't be confused with a login token or a voice-session token. A ticket is not a JWT, so
/// no other endpoint accepts it, and it has no state to store, so any instance can check one another issued. It only says who the
/// user is; what a connection may do is still decided by the hub (the Live View checks in the database that the user is an admin).
/// </summary>
public sealed class RealtimeTicketService : IRealtimeTicketService
{
    /// <summary>Long enough to open the connection (a reconnect asks for a new one), short enough to be worthless if it leaks.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(2);

    private readonly byte[] _key;
    private readonly TimeProvider _clock;

    public RealtimeTicketService(IConfiguration configuration, TimeProvider clock)
    {
        var secret = configuration[AppSettings.Jwt.Secret]
            ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Jwt.Secret}");
        _key = SHA256.HashData(Encoding.UTF8.GetBytes($"realtime:{secret}"));
        _clock = clock;
    }

    public string Issue(Guid userId, out DateTimeOffset expiresAt)
    {
        expiresAt = _clock.GetUtcNow().Add(Lifetime);
        var payload = $"{userId:N}.{expiresAt.ToUnixTimeSeconds()}";
        return $"{payload}.{Sign(payload)}";
    }

    public Guid? Validate(string? ticket)
    {
        if (string.IsNullOrEmpty(ticket) || ticket.Length > 128) return null;
        var split = ticket.LastIndexOf('.');
        if (split < 0) return null;

        var payload = ticket[..split];
        var given = Encoding.ASCII.GetBytes(ticket[(split + 1)..]);
        var expected = Encoding.ASCII.GetBytes(Sign(payload));
        if (!CryptographicOperations.FixedTimeEquals(given, expected)) return null;

        var parts = payload.Split('.');
        if (parts.Length != 2 || !Guid.TryParseExact(parts[0], "N", out var userId) || !long.TryParse(parts[1], out var expiry)) return null;
        return expiry < _clock.GetUtcNow().ToUnixTimeSeconds() ? null : userId;
    }

    private string Sign(string payload) => Convert.ToBase64String(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes(payload)))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
