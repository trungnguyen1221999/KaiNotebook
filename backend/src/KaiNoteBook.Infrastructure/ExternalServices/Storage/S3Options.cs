namespace KaiNoteBook.Infrastructure.ExternalServices.Storage;

/// <summary>Settings for <see cref="S3FileStorage"/>, read from configuration (see <see cref="AppSettings.S3"/>).</summary>
public sealed record S3Options(string Endpoint, string Region, string Bucket, string AccessKeyId, string SecretAccessKey);
