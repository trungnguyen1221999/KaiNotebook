using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class UpdateSharePersonCommandHandler : IRequestHandler<UpdateSharePersonCommand, Result>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;

    public UpdateSharePersonCommandHandler(IRepository<Notebook> notebooks, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result> Handle(UpdateSharePersonCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return Result.Failure(NotebookApplicationErrors.NotFound);
        if (notebook.OwnerId != request.RequestingUserId) return Result.Failure(NotebookApplicationErrors.OwnerOnly);

        var email = Email.Create(request.Email);
        var share = notebook.Shares.FirstOrDefault(s => s.Email == email);
        if (share is null) return Result.Failure("That person isn't invited to this notebook.");

        if (request.NewRole is { } role) share.ChangeRole(role);
        else notebook.RemoveShare(share.Id);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}
