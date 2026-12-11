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

    public GetSharedNotebooksQueryHandler(IRepository<Notebook> notebooks)
    {
        _notebooks = notebooks;
    }

    public async Task<IReadOnlyList<NotebookWithRoleDto>> Handle(GetSharedNotebooksQuery request, CancellationToken cancellationToken)
    {
        var notebooks = await _notebooks.ListAsync(new NotebooksSharedWithEmailSpecification(request.UserEmail), cancellationToken);

        return [.. notebooks
            .Where(n => n.OwnerId != request.UserId)
            .Select(n =>
            {
                var role = NotebookAccess.Resolve(n, request.UserId, request.UserEmail) ?? NotebookRole.View;
                return new NotebookWithRoleDto(NotebookDto.FromEntity(n), role);
            })];
    }
}
