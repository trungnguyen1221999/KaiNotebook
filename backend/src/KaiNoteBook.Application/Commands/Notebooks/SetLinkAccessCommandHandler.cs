using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class SetLinkAccessCommandHandler : IRequestHandler<SetLinkAccessCommand, Result>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;

    public SetLinkAccessCommandHandler(IRepository<Notebook> notebooks, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result> Handle(SetLinkAccessCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FindByIdAsync(request.NotebookId, cancellationToken);
        if (notebook is null) return Result.Failure(NotebookApplicationErrors.NotFound);
        if (notebook.OwnerId != request.RequestingUserId) return Result.Failure(NotebookApplicationErrors.OwnerOnly);

        notebook.SetLinkAccess(request.Access);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}
