using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class InviteByEmailCommandHandler : IRequestHandler<InviteByEmailCommand, Result<int>>
{
    private const int MaxInvitees = 20;
    private const int MaxMessageLength = 500;

    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;

    public InviteByEmailCommandHandler(IRepository<Notebook> notebooks, IUnitOfWork unitOfWork)
    {
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result<int>> Handle(InviteByEmailCommand request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null) return Result.Failure<int>(NotebookApplicationErrors.NotFound);
        if (notebook.OwnerId != request.RequestingUserId) return Result.Failure<int>(NotebookApplicationErrors.OwnerOnly);

        var requestingEmail = Email.Create(request.RequestingUserEmail);
        var emails = request.Emails.Select(e => e.Trim().ToLowerInvariant()).Distinct().ToList();
        if (emails.Count > MaxInvitees) return Result.Failure<int>(NotebookApplicationErrors.TooManyInvitees);
        if (request.Message?.Trim().Length > MaxMessageLength) return Result.Failure<int>(NotebookApplicationErrors.InviteMessageTooLong);
        var added = 0;

        try
        {
            foreach (var raw in emails)
            {
                var email = Email.Create(raw);
                if (email == requestingEmail) continue; // the owner already has full access

                var existing = notebook.Shares.FirstOrDefault(s => s.Email == email);
                if (existing is not null) existing.ChangeRole(request.Role);
                else notebook.InviteByEmail(raw, request.Role, request.RequestingUserId, request.Notify, request.Message);
                added++;
            }
        }
        catch (DomainException ex)
        {
            return Result.Failure<int>(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success(added);
    }
}
