using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Application.Templates;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class SaveNotebookContentCommandHandler : IRequestHandler<SaveNotebookContentCommand, Result>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IRepository<CustomTemplate> _templates;

    public SaveNotebookContentCommandHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IUnitOfWork unitOfWork, IRepository<CustomTemplate> templates)
    {
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
        _templates = templates;
    }

    public async Task<Result> Handle(SaveNotebookContentCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return Result.Failure(NotebookApplicationErrors.NotFound);

        var role = NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        if (role is null || !NotebookAccess.CanEdit(role.Value)) return Result.Failure(NotebookApplicationErrors.NoEditAccess);

        // Every page of the notebook, not just the ones in this batch — simpler and
        // safe (a notebook's page count stays small) than resolving each id's
        // notebook membership one at a time.
        var pages = (await _pages.ListAsync(new PagesByNotebookSpecification(request.NotebookId), cancellationToken)).ToDictionary(p => p.Id);

        // Which paper each page is asked to have is checked before anything changes, so a template that isn't available refuses the whole save.
        var choices = new Dictionary<Guid, TemplateChoice>();
        foreach (var order in request.Pages ?? [])
        {
            var choice = await TemplateChoices.ResolveAsync(
                _templates, order.Template, order.CustomTemplateId,
                id => notebook.DefaultChoice.TemplateId == id || pages.Values.Any(p => p.Choice.TemplateId == id), cancellationToken);
            if (choice.IsFailure) return Result.Failure(choice.Error!);
            choices[order.Id] = choice.Value;
        }

        try
        {
            foreach (var deletedId in request.DeletedPageIds)
            {
                if (pages.Remove(deletedId, out var page)) _pages.Remove(page);
            }

            if (request.Pages is { Count: > 0 })
            {
                foreach (var order in request.Pages)
                {
                    if (pages.TryGetValue(order.Id, out var page))
                    {
                        page.MoveTo(order.Position);
                        page.ChangeTemplate(choices[order.Id]);
                    }
                    else
                    {
                        var newPage = notebook.AddPage(order.Position, choices[order.Id], order.Id);
                        _pages.Add(newPage);
                        pages[newPage.Id] = newPage;
                    }
                }
            }

            foreach (var elementId in request.DeletedElementIds)
            {
                var owner = pages.Values.FirstOrDefault(p => p.Elements.Any(e => e.Id == elementId));
                owner?.RemoveElement(elementId);
            }

            foreach (var group in request.Upserts.GroupBy(u => u.PageId))
            {
                // Silently skips an id that isn't (or no longer is) one of this notebook's pages.
                if (!pages.TryGetValue(group.Key, out var page)) continue;

                foreach (var upsert in group)
                {
                    var existing = page.Elements.FirstOrDefault(e => e.Id == upsert.Id);
                    if (existing is not null)
                    {
                        existing.MoveTo(upsert.X, upsert.Y);
                        existing.Resize(upsert.Width, upsert.Height);
                        existing.SetZIndex(upsert.ZIndex);
                        existing.SetData(upsert.DataJson);
                    }
                    else
                    {
                        page.AddElement(upsert.Type, upsert.X, upsert.Y, upsert.Width, upsert.Height, upsert.ZIndex, upsert.DataJson, upsert.Id);
                    }
                }
            }

            notebook.NotifyContentChanged();
        }
        catch (DomainException ex)
        {
            return Result.Failure(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}
