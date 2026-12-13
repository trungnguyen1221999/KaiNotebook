using System.Text.RegularExpressions;

namespace KaiNoteBook.Application.Common;

/// <summary>
/// How files are named and limited in storage. Keys stay the same as the previous Next.js app
/// used, so existing files keep working: <c>covers/{userId}/{uuid}.{ext}</c> for custom covers and
/// <c>notebooks/{ownerId}/{notebookId}/{uuid}{.ext}</c> for everything uploaded into a notebook
/// (under the owner's prefix even when an editor uploads, so every key ties back to one notebook).
/// </summary>
public static partial class StorageKeys
{
    public const long CoverMaxBytes = 5 * 1024 * 1024;
    public const long ImageMaxBytes = 10 * 1024 * 1024;
    public const long FileMaxBytes = 25 * 1024 * 1024;

    public static readonly IReadOnlyDictionary<string, string> CoverTypes = new Dictionary<string, string>
    {
        ["image/jpeg"] = "jpg",
        ["image/png"] = "png",
        ["image/webp"] = "webp",
        ["image/avif"] = "avif",
    };

    public static readonly IReadOnlyList<string> ImageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];

    public static string CoverPrefix(Guid userId) => $"covers/{userId}/";

    public static string NewCoverKey(Guid userId, string contentType) =>
        $"{CoverPrefix(userId)}{Guid.NewGuid()}.{CoverTypes[contentType]}";

    /// <summary>Whether <paramref name="key"/> is a cover key issued to this user.</summary>
    public static bool IsCoverKeyOf(Guid userId, string key) =>
        CoverKey().Match(key) is { Success: true } m && m.Groups[1].Value.Equals(userId.ToString(), StringComparison.OrdinalIgnoreCase);

    public static string NotebookPrefix(Guid ownerId, Guid notebookId) => $"{OwnerPrefix(ownerId)}{notebookId}/";

    /// <summary>Everything uploaded into any notebook this user owns.</summary>
    public static string OwnerPrefix(Guid ownerId) => $"notebooks/{ownerId}/";

    public static string NewAssetKey(Guid ownerId, Guid notebookId, string fileName)
    {
        var dot = fileName.LastIndexOf('.');
        var extension = dot >= 0 ? NonAlphanumeric().Replace(fileName[(dot + 1)..].ToLowerInvariant(), "") : "";
        if (extension.Length > 10) extension = extension[..10];
        return $"{NotebookPrefix(ownerId, notebookId)}{Guid.NewGuid()}{(extension.Length > 0 ? "." + extension : "")}";
    }

    /// <summary>The notebook an uploaded file belongs to, or false if <paramref name="key"/> isn't a notebook asset key.</summary>
    public static bool TryParseAssetKey(string key, out Guid ownerId, out Guid notebookId)
    {
        ownerId = notebookId = Guid.Empty;
        if (key.Length > 300 || key.Contains("..")) return false;
        var match = AssetKey().Match(key);
        return match.Success && Guid.TryParse(match.Groups[1].Value, out ownerId) && Guid.TryParse(match.Groups[2].Value, out notebookId);
    }

    [GeneratedRegex(@"^covers/([0-9a-f-]{36})/[0-9a-f-]{36}\.(jpg|png|webp|avif)$", RegexOptions.IgnoreCase)]
    private static partial Regex CoverKey();

    [GeneratedRegex(@"^notebooks/([0-9a-f-]{36})/([0-9a-f-]{36})/[^/]+$", RegexOptions.IgnoreCase)]
    private static partial Regex AssetKey();

    [GeneratedRegex("[^a-z0-9]")]
    private static partial Regex NonAlphanumeric();
}
