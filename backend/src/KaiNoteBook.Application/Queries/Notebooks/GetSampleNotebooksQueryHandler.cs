using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Samples;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetSampleNotebooksQueryHandler : IRequestHandler<GetSampleNotebooksQuery, IReadOnlyList<SampleNotebookDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public GetSampleNotebooksQueryHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<IReadOnlyList<SampleNotebookDto>> Handle(GetSampleNotebooksQuery request, CancellationToken cancellationToken)
    {
        var stored = await _notebooks.ListAsync(new NotebooksByOwnerSpecification(SampleNotebooks.OwnerId), cancellationToken);
        var order = SampleCatalog.Ids.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);

        var result = new List<SampleNotebookDto>();
        foreach (var notebook in stored.Where(n => order.ContainsKey(n.Id)).OrderBy(n => order[n.Id]))
        {
            result.Add(new SampleNotebookDto(await NotebookDtoFactory.CreateAsync(_storage, notebook, cancellationToken), NotebookRole.View, SampleCatalog.ArtOf(notebook.Id) ?? string.Empty));
        }

        return result;
    }
}
