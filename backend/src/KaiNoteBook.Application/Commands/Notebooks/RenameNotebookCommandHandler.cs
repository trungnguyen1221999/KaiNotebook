using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class RenameNotebookCommandHandler : IRequestHandler<RenameNotebookCommand, Result<NotebookDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IFileStorage _storage;

    public RenameNotebookCommandHandler(IRepository<Notebook> notebooks, IUnitOfWork unitOfWork, IFileStorage storage)
    {
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
        _storage = storage;
    }

    public async Task<Result<NotebookDto>> Handle(RenameNotebookCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return Result.Failure<NotebookDto>(NotebookApplicationErrors.NotFound);
        if (notebook.OwnerId != request.RequestingUserId) return Result.Failure<NotebookDto>(NotebookApplicationErrors.OwnerOnly);

        try
        {
            notebook.Rename(request.Title);
        }
        catch (DomainException ex)
        {
            return Result.Failure<NotebookDto>(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success(await NotebookDtoFactory.CreateAsync(_storage, notebook, cancellationToken));
    }
}
