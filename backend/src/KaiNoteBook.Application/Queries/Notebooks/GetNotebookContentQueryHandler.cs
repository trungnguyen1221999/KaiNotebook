using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebookContentQueryHandler : IRequestHandler<GetNotebookContentQuery, NotebookContentDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;

    public GetNotebookContentQueryHandler(IRepository<Notebook> notebooks, IRepository<Page> pages)
    {
        _notebooks = notebooks;
        _pages = pages;
    }

    public async Task<NotebookContentDto?> Handle(GetNotebookContentQuery request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return null;
        if (NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail) is null) return null;

        var pages = await _pages.ListAsync(new PagesByNotebookSpecification(request.NotebookId), cancellationToken);
        return NotebookContentDto.FromEntities(pages);
    }
}
