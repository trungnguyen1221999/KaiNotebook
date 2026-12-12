using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetSharedNotebooksQueryHandler : IRequestHandler<GetSharedNotebooksQuery, IReadOnlyList<NotebookWithRoleDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public GetSharedNotebooksQueryHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<IReadOnlyList<NotebookWithRoleDto>> Handle(GetSharedNotebooksQuery request, CancellationToken cancellationToken)
    {
        var notebooks = await _notebooks.ListAsync(new NotebooksSharedWithEmailSpecification(request.UserEmail), cancellationToken);

        var result = new List<NotebookWithRoleDto>();
        foreach (var n in notebooks.Where(n => n.OwnerId != request.UserId))
        {
            var role = NotebookAccess.Resolve(n, request.UserId, request.UserEmail) ?? NotebookRole.View;
            result.Add(new NotebookWithRoleDto(await NotebookDtoFactory.CreateAsync(_storage, n, cancellationToken), role));
        }

        return result;
    }
}
