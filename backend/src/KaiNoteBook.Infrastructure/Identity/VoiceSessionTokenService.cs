using System.Security.Cryptography;
using System.Text;
using KaiNoteBook.Application.Common.Interfaces;
using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Infrastructure.Identity;

/// <summary>
/// Voice-session tokens: <c>userId.notebookId.expiryUnixSeconds.signature</c>, signed with HMAC-SHA256
/// under a key derived from <see cref="AppSettings.Jwt.Secret"/> so it can't be confused with a login token.
/// </summary>
public sealed class VoiceSessionTokenService : IVoiceSessionTokenService
{
    /// <summary>How long one recording session may keep transcribing.</summary>
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(3);

    private readonly byte[] _key;

    public VoiceSessionTokenService(IConfiguration configuration)
    {
        var secret = configuration[AppSettings.Jwt.Secret]
            ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Jwt.Secret}");
        _key = SHA256.HashData(Encoding.UTF8.GetBytes($"voice-session:{secret}"));
    }

    public string Issue(Guid userId, Guid notebookId, out DateTimeOffset expiresAt)
    {
        expiresAt = DateTimeOffset.UtcNow.Add(Lifetime);
        var payload = $"{userId:N}.{notebookId:N}.{expiresAt.ToUnixTimeSeconds()}";
        return $"{payload}.{Sign(payload)}";
    }

    public VoiceSessionTokenStatus Validate(string? token, Guid userId, Guid notebookId)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 256) return VoiceSessionTokenStatus.Invalid;
        var split = token.LastIndexOf('.');
        if (split < 0) return VoiceSessionTokenStatus.Invalid;

        var payload = token[..split];
        var given = Encoding.ASCII.GetBytes(token[(split + 1)..]);
        var expected = Encoding.ASCII.GetBytes(Sign(payload));
        if (!CryptographicOperations.FixedTimeEquals(given, expected)) return VoiceSessionTokenStatus.Invalid;

        var parts = payload.Split('.');
        if (parts.Length != 3
            || parts[0] != userId.ToString("N")
            || parts[1] != notebookId.ToString("N")
            || !long.TryParse(parts[2], out var expiry))
            return VoiceSessionTokenStatus.Invalid;

        return expiry < DateTimeOffset.UtcNow.ToUnixTimeSeconds() ? VoiceSessionTokenStatus.Expired : VoiceSessionTokenStatus.Valid;
    }

    private string Sign(string payload) => Convert.ToBase64String(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes(payload)))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
