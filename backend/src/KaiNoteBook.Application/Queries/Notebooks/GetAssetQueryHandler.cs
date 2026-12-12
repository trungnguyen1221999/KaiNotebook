using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetAssetQueryHandler : IRequestHandler<GetAssetQuery, AssetDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public GetAssetQueryHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<AssetDto?> Handle(GetAssetQuery request, CancellationToken cancellationToken)
    {
        if (!StorageKeys.TryParseAssetKey(request.Key, out var ownerId, out var notebookId)) return null;

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(notebookId), cancellationToken);
        // The key's owner must really own the notebook, so a key can't be forged to reach another notebook's files.
        if (notebook is null || notebook.OwnerId != ownerId) return null;
        if (NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail) is null) return null;

        StoredFileInfo? info = null;
        if (request.IncludeInfo)
        {
            info = await _storage.GetInfoAsync(request.Key, cancellationToken);
            if (info is null) return null;
        }

        var url = await _storage.CreateDownloadUrlAsync(request.Key, request.DownloadName, cancellationToken);
        return new AssetDto(url, info?.Size, info?.ContentType);
    }
}
