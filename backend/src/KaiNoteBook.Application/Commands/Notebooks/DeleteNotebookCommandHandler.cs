using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class DeleteNotebookCommandHandler : IRequestHandler<DeleteNotebookCommand, Result>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;

    public DeleteNotebookCommandHandler(IRepository<Notebook> notebooks, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result> Handle(DeleteNotebookCommand request, CancellationToken cancellationToken)
    {
        // Loaded by id alone (no need for its shares) — deleting cascades pages,
        // elements and shares at the database level; see NotebookConfiguration.
        var notebook = await _notebooks.FindByIdAsync(request.NotebookId, cancellationToken);
        if (notebook is null) return Result.Failure(NotebookApplicationErrors.NotFound);
        if (notebook.OwnerId != request.RequestingUserId) return Result.Failure(NotebookApplicationErrors.OwnerOnly);

        notebook.Delete();
        _notebooks.Remove(notebook);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}
