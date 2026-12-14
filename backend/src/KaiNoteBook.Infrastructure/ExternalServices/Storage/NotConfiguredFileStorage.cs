using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Infrastructure.ExternalServices.Storage;

/// <summary>
/// Used when no S3 settings are configured: the API still starts (and notebooks without custom
/// files keep working), but anything that needs storage fails with a clear message.
/// </summary>
public sealed class NotConfiguredFileStorage : IFileStorage
{
    private static InvalidOperationException NotConfigured() =>
        new("File storage is not configured. Set S3:Endpoint, S3:Region, S3:Bucket, S3:AccessKeyId and S3:SecretAccessKey.");

    public Task<string> CreateUploadUrlAsync(string key, string contentType, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<string> CreateDownloadUrlAsync(string key, string? downloadName = null, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<StoredFileInfo?> GetInfoAsync(string key, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task DeleteAsync(string key, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task DeleteByPrefixAsync(string prefix, CancellationToken cancellationToken = default) => throw NotConfigured();
}
