using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebooksQueryHandler : IRequestHandler<GetNotebooksQuery, IReadOnlyList<NotebookDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public GetNotebooksQueryHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<IReadOnlyList<NotebookDto>> Handle(GetNotebooksQuery request, CancellationToken cancellationToken)
    {
        var notebooks = await _notebooks.ListAsync(new NotebooksByOwnerSpecification(request.OwnerId, request.Search), cancellationToken);
        return await NotebookDtoFactory.CreateManyAsync(_storage, notebooks, cancellationToken);
    }
}
