using System.Security.Cryptography;
using System.Text;

namespace KaiNoteBook.Infrastructure.Settings;

/// <summary>Encrypts a secret before it goes into the database and decrypts it when it is read back.</summary>
public interface ISecretProtector
{
    /// <param name="context">What the value is for (its setting key). It is bound into the encryption, so a value copied to another setting does not decrypt.</param>
    string Protect(string plainText, string context);

    /// <summary>Throws <see cref="CryptographicException"/> if the value was not made with this key and context, or was changed.</summary>
    string Unprotect(string protectedText, string context);
}

/// <summary>
/// AES-256-GCM with a random nonce for every value. The stored form is the base64 of nonce (12 bytes), tag (16 bytes) and
/// ciphertext. The key (the master key) is kept outside the database, so a copy of the database alone does not give up the secrets.
/// </summary>
public sealed class AesGcmSecretProtector : ISecretProtector
{
    public const int KeyBytes = 32;
    private const int NonceBytes = 12;
    private const int TagBytes = 16;

    private readonly byte[] _key;

    public AesGcmSecretProtector(byte[] key)
    {
        if (key.Length != KeyBytes) throw new ArgumentException($"The master key must be {KeyBytes} bytes.", nameof(key));
        _key = key;
    }

    /// <summary>Reads a master key written as base64 (what <see cref="GenerateKey"/> returns). Throws a message that says what is wrong.</summary>
    public static AesGcmSecretProtector FromBase64(string base64)
    {
        try
        {
            return new AesGcmSecretProtector(Convert.FromBase64String(base64.Trim()));
        }
        catch (Exception ex) when (ex is FormatException or ArgumentException)
        {
            throw new InvalidOperationException($"Integrations:MasterKey must be {KeyBytes} random bytes written as base64 (see docs/configuration.md).");
        }
    }

    public static string GenerateKey() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(KeyBytes));

    public string Protect(string plainText, string context)
    {
        var plain = Encoding.UTF8.GetBytes(plainText);
        var nonce = RandomNumberGenerator.GetBytes(NonceBytes);
        var cipher = new byte[plain.Length];
        var tag = new byte[TagBytes];

        using var aes = new AesGcm(_key, TagBytes);
        aes.Encrypt(nonce, plain, cipher, tag, Encoding.UTF8.GetBytes(context));

        return Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    public string Unprotect(string protectedText, string context)
    {
        byte[] all;
        try
        {
            all = Convert.FromBase64String(protectedText);
        }
        catch (FormatException ex)
        {
            throw new CryptographicException("The stored value is not valid.", ex);
        }

        if (all.Length < NonceBytes + TagBytes) throw new CryptographicException("The stored value is too short.");

        var nonce = all.AsSpan(0, NonceBytes);
        var tag = all.AsSpan(NonceBytes, TagBytes);
        var cipher = all.AsSpan(NonceBytes + TagBytes);
        var plain = new byte[cipher.Length];

        using var aes = new AesGcm(_key, TagBytes);
        aes.Decrypt(nonce, cipher, tag, plain, Encoding.UTF8.GetBytes(context));
        return Encoding.UTF8.GetString(plain);
    }
}
