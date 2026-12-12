using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class UpdateTemplateSlotCommandHandler : IRequestHandler<UpdateTemplateSlotCommand, Result<PageDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IUnitOfWork _unitOfWork;

    public UpdateTemplateSlotCommandHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result<PageDto>> Handle(UpdateTemplateSlotCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        var role = notebook is null ? null : NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        if (notebook is null || role is null) return Result.Failure<PageDto>(NotebookApplicationErrors.NotFound);
        if (!NotebookAccess.CanEdit(role.Value)) return Result.Failure<PageDto>(NotebookApplicationErrors.NoEditAccess);

        var page = await _pages.FindByIdAsync(request.PageId, cancellationToken);
        if (page is null || page.NotebookId != notebook.Id) return Result.Failure<PageDto>(NotebookApplicationErrors.PageNotFound);

        try
        {
            page.CustomizeSlot(request.Key, request.Label, request.Hidden, request.OffsetX, request.OffsetY);
            notebook.NotifyContentChanged();
        }
        catch (DomainException ex)
        {
            return Result.Failure<PageDto>(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success(PageDto.FromEntity(page));
    }
}
