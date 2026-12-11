using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class CreateNotebookCommandHandler : IRequestHandler<CreateNotebookCommand, Result<NotebookDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IUnitOfWork _unitOfWork;

    public CreateNotebookCommandHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result<NotebookDto>> Handle(CreateNotebookCommand request, CancellationToken cancellationToken)
    {
        try
        {
            var notebook = Notebook.Create(request.OwnerId, request.Title, request.Template);
            var cover = request.CoverImageKey is not null
                ? Cover.Create(request.CoverImageKey, request.CoverPreset ?? CoverPreset.Indigo)
                : Cover.Create(request.CoverPreset ?? CoverPreset.Indigo);
            notebook.ChangeCover(cover);

            var firstPage = notebook.AddPage(position: 0);

            _notebooks.Add(notebook);
            _pages.Add(firstPage);
            await _unitOfWork.SaveChangesAsync(cancellationToken);

            return Result.Success(NotebookDto.FromEntity(notebook));
        }
        catch (DomainException ex)
        {
            return Result.Failure<NotebookDto>(ex.Message);
        }
    }
}
