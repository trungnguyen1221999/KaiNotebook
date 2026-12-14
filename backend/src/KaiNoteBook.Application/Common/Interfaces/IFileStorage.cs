namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>What storage knows about a stored file.</summary>
public sealed record StoredFileInfo(long Size, string ContentType);

/// <summary>
/// Stores users' files (notebook covers, images and files placed on pages). Implemented in
/// Infrastructure over an object store (S3); the Application layer only deals in keys.
/// Browsers upload and download directly with short-lived signed URLs, so file bytes never pass through the API.
/// </summary>
public interface IFileStorage
{
    /// <summary>A short-lived URL the browser can PUT the file to; it must send the same <paramref name="contentType"/>.</summary>
    Task<string> CreateUploadUrlAsync(string key, string contentType, CancellationToken cancellationToken = default);

    /// <summary>A short-lived URL for reading a private file. With <paramref name="downloadName"/>, the browser saves it under that name instead of displaying it.</summary>
    Task<string> CreateDownloadUrlAsync(string key, string? downloadName = null, CancellationToken cancellationToken = default);

    /// <summary>Size and type of a stored file, or null if it doesn't exist.</summary>
    Task<StoredFileInfo?> GetInfoAsync(string key, CancellationToken cancellationToken = default);

    /// <summary>The whole file, or null if it doesn't exist. Check its size with <see cref="GetInfoAsync"/> first.</summary>
    Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);

    /// <summary>Deletes every file whose key starts with <paramref name="prefix"/>.</summary>
    Task DeleteByPrefixAsync(string prefix, CancellationToken cancellationToken = default);
}
