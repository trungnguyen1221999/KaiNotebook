using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Application.Specifications.Templates;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Templates;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetNotebookContentQueryHandler : IRequestHandler<GetNotebookContentQuery, NotebookContentDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IRepository<CustomTemplate> _templates;

    public GetNotebookContentQueryHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IRepository<CustomTemplate> templates)
    {
        _notebooks = notebooks;
        _pages = pages;
        _templates = templates;
    }

    public async Task<NotebookContentDto?> Handle(GetNotebookContentQuery request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return null;
        if (NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail) is null) return null;

        var pages = await _pages.ListAsync(new PagesByNotebookSpecification(request.NotebookId), cancellationToken);

        // The stored templates the pages use (admin-made ones, and the ones the app started with), so they can be drawn even if an admin has since stopped offering them.
        var ids = pages.Select(p => p.Choice.TemplateId).Append(notebook.DefaultChoice.TemplateId).Distinct().ToList();
        var templates = await _templates.ListAsync(new TemplatesByIdsSpecification(ids), cancellationToken);

        return NotebookContentDto.FromEntities(pages, [.. templates.Select(CustomTemplateDto.From)]);
    }
}
