using System.Security.Cryptography;
using System.Text;
using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Infrastructure.Identity;

/// <summary>
/// <see cref="IVisitorHasher"/> with HMAC-SHA256. A key made from the secret and the day (UTC) signs "address and browser", so the same
/// visitor gets a different id every day and no id can be turned back into an address.
/// </summary>
internal sealed class HmacVisitorHasher : IVisitorHasher
{
    private readonly byte[] _secret;

    public HmacVisitorHasher(string secret)
    {
        _secret = Encoding.UTF8.GetBytes(secret);
    }

    public string Hash(string ipAddress, string userAgent, DateTimeOffset at)
    {
        var dayKey = HMACSHA256.HashData(_secret, Encoding.UTF8.GetBytes("visitor:" + at.UtcDateTime.ToString("yyyy-MM-dd")));
        var mac = HMACSHA256.HashData(dayKey, Encoding.UTF8.GetBytes(ipAddress + "\n" + userAgent));
        return Convert.ToHexStringLower(mac.AsSpan(0, 16));
    }
}
