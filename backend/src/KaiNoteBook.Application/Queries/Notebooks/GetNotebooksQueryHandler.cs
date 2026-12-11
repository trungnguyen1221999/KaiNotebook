using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebooksQueryHandler : IRequestHandler<GetNotebooksQuery, IReadOnlyList<NotebookDto>>
{
    private readonly IRepository<Notebook> _notebooks;

    public GetNotebooksQueryHandler(IRepository<Notebook> notebooks)
    {
        _notebooks = notebooks;
    }

    public async Task<IReadOnlyList<NotebookDto>> Handle(GetNotebooksQuery request, CancellationToken cancellationToken)
    {
        var notebooks = await _notebooks.ListAsync(new NotebooksByOwnerSpecification(request.OwnerId, request.Search), cancellationToken);
        return [.. notebooks.Select(NotebookDto.FromEntity)];
    }
}
