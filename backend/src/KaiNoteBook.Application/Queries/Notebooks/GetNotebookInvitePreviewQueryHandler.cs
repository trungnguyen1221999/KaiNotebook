using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebookInvitePreviewQueryHandler : IRequestHandler<GetNotebookInvitePreviewQuery, NotebookInvitePreviewDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<User> _users;

    public GetNotebookInvitePreviewQueryHandler(IRepository<Notebook> notebooks, IRepository<User> users)
    {
        _notebooks = notebooks;
        _users = users;
    }

    public async Task<NotebookInvitePreviewDto?> Handle(GetNotebookInvitePreviewQuery request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FindByIdAsync(request.NotebookId, cancellationToken);
        if (notebook is null) return null;

        var owner = await _users.FindByIdAsync(notebook.OwnerId, cancellationToken);
        return new NotebookInvitePreviewDto(notebook.Title, notebook.Emoji, owner?.Name);
    }
}
