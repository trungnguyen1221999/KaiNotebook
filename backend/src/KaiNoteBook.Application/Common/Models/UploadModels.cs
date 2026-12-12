namespace KaiNoteBook.Application.Common.Models;

/// <summary>Where the browser should upload a file: <see cref="Url"/> accepts a PUT with this <see cref="ContentType"/>; <see cref="Key"/> is what to store afterwards.</summary>
public sealed record UploadTicketDto(string Key, string Url, string ContentType);

/// <summary>What kind of file is being placed on a page; they have different size limits.</summary>
public enum AssetKind
{
    Image,
    File,
}

/// <summary>A readable stored file. Size and type are only filled in when asked for.</summary>
public sealed record AssetDto(string Url, long? Size, string? ContentType);
