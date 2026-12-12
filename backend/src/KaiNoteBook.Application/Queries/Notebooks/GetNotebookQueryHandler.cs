using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebookQueryHandler : IRequestHandler<GetNotebookQuery, NotebookWithRoleDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public GetNotebookQueryHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<NotebookWithRoleDto?> Handle(GetNotebookQuery request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return null;

        var role = NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        return role is null ? null : new NotebookWithRoleDto(await NotebookDtoFactory.CreateAsync(_storage, notebook, cancellationToken), role.Value);
    }
}
