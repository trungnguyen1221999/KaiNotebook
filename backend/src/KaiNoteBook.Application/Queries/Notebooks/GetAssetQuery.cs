using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>
/// A signed URL for reading a file uploaded into a notebook, when the user may open that notebook
/// (as its owner, by invite or through link access). Null if the key isn't a notebook file or there's no access.
/// With <paramref name="IncludeInfo"/>, also returns its size and type (null if the file isn't in storage).
/// </summary>
public sealed record GetAssetQuery(
    Guid RequestingUserId,
    string? RequestingUserEmail,
    string Key,
    string? DownloadName = null,
    bool IncludeInfo = false) : IRequest<AssetDto?>;
