using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Common;

/// <summary>Builds <see cref="NotebookDto"/>s, signing the custom cover image's URL.</summary>
public static class NotebookDtoFactory
{
    public static async Task<NotebookDto> CreateAsync(IFileStorage storage, Notebook notebook, CancellationToken cancellationToken)
    {
        string? coverUrl = null;
        if (notebook.Cover.CustomImageKey is { } key)
        {
            try
            {
                coverUrl = await storage.CreateDownloadUrlAsync(key, cancellationToken: cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // A cover that can't be signed (storage not configured) shouldn't stop the notebook from being listed; the preset shows instead.
            }
        }

        return NotebookDto.FromEntity(notebook, coverUrl);
    }

    public static async Task<IReadOnlyList<NotebookDto>> CreateManyAsync(IFileStorage storage, IEnumerable<Notebook> notebooks, CancellationToken cancellationToken)
    {
        var dtos = new List<NotebookDto>();
        foreach (var notebook in notebooks) dtos.Add(await CreateAsync(storage, notebook, cancellationToken));
        return dtos;
    }
}
