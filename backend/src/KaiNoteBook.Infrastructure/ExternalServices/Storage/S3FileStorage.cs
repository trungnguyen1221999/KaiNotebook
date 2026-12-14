using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Infrastructure.ExternalServices.Storage;

/// <summary><see cref="IFileStorage"/> backed by an S3-compatible bucket (private; access is only through signed URLs).</summary>
public sealed class S3FileStorage : IFileStorage
{
    private static readonly TimeSpan UploadUrlLifetime = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan DownloadUrlLifetime = TimeSpan.FromHours(1);

    private readonly IAmazonS3 _client;
    private readonly string _bucket;

    public S3FileStorage(IAmazonS3 client, S3Options options)
    {
        _client = client;
        _bucket = options.Bucket;
    }

    public static IAmazonS3 CreateClient(S3Options options) => new AmazonS3Client(
        new BasicAWSCredentials(options.AccessKeyId, options.SecretAccessKey),
        new AmazonS3Config
        {
            ServiceURL = options.Endpoint,
            AuthenticationRegion = options.Region,
            ForcePathStyle = true,
            // Without this, presigned browser uploads carry a checksum the browser doesn't send, and fail.
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
        });

    public Task<string> CreateUploadUrlAsync(string key, string contentType, CancellationToken cancellationToken = default)
    {
        var url = _client.GetPreSignedURL(new GetPreSignedUrlRequest
        {
            BucketName = _bucket,
            Key = key,
            Verb = HttpVerb.PUT,
            ContentType = contentType,
            Expires = DateTime.UtcNow.Add(UploadUrlLifetime),
        });
        return Task.FromResult(url);
    }

    public Task<string> CreateDownloadUrlAsync(string key, string? downloadName = null, CancellationToken cancellationToken = default)
    {
        var request = new GetPreSignedUrlRequest
        {
            BucketName = _bucket,
            Key = key,
            Verb = HttpVerb.GET,
            Expires = DateTime.UtcNow.Add(DownloadUrlLifetime),
        };
        if (!string.IsNullOrWhiteSpace(downloadName))
        {
            var safe = downloadName.Replace('"', '_').Replace('\\', '_').Replace('\r', '_').Replace('\n', '_');
            request.ResponseHeaderOverrides.ContentDisposition =
                $"attachment; filename=\"{safe}\"; filename*=UTF-8''{Uri.EscapeDataString(downloadName)}";
        }

        return Task.FromResult(_client.GetPreSignedURL(request));
    }

    public async Task<StoredFileInfo?> GetInfoAsync(string key, CancellationToken cancellationToken = default)
    {
        try
        {
            var metadata = await _client.GetObjectMetadataAsync(_bucket, key, cancellationToken);
            return new StoredFileInfo(metadata.ContentLength, metadata.Headers.ContentType ?? "");
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken = default)
    {
        try
        {
            using var response = await _client.GetObjectAsync(_bucket, key, cancellationToken);
            using var buffer = new MemoryStream();
            await response.ResponseStream.CopyToAsync(buffer, cancellationToken);
            return buffer.ToArray();
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default) =>
        _client.DeleteObjectAsync(_bucket, key, cancellationToken);

    public async Task DeleteByPrefixAsync(string prefix, CancellationToken cancellationToken = default)
    {
        string? continuationToken = null;
        do
        {
            var listing = await _client.ListObjectsV2Async(
                new ListObjectsV2Request { BucketName = _bucket, Prefix = prefix, ContinuationToken = continuationToken },
                cancellationToken);

            var keys = (listing.S3Objects ?? []).Select(o => new KeyVersion { Key = o.Key }).ToList();
            if (keys.Count > 0)
            {
                await _client.DeleteObjectsAsync(
                    new DeleteObjectsRequest { BucketName = _bucket, Objects = keys, Quiet = true },
                    cancellationToken);
            }

            continuationToken = listing.IsTruncated == true ? listing.NextContinuationToken : null;
        }
        while (continuationToken is not null);
    }
}
