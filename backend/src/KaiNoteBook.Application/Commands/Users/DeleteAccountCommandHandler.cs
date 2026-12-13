using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class DeleteAccountCommandHandler : IRequestHandler<DeleteAccountCommand, Result>
{
    private readonly IRepository<User> _users;
    private readonly IRepository<Notebook> _notebooks;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IFileStorage _storage;
    private readonly ILogger<DeleteAccountCommandHandler> _logger;

    public DeleteAccountCommandHandler(
        IRepository<User> users,
        IRepository<Notebook> notebooks,
        IUnitOfWork unitOfWork,
        IFileStorage storage,
        ILogger<DeleteAccountCommandHandler> logger)
    {
        _users = users;
        _notebooks = notebooks;
        _unitOfWork = unitOfWork;
        _storage = storage;
        _logger = logger;
    }

    public async Task<Result> Handle(DeleteAccountCommand request, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);

        // Notebooks cascade their pages, elements and shares in the database; Delete() queues the
        // clean-up of each one's files.
        foreach (var notebook in await _notebooks.ListAsync(new NotebooksByOwnerSpecification(user.Id), cancellationToken))
        {
            notebook.Delete();
            _notebooks.Remove(notebook);
        }

        if (user.Email is { } email)
        {
            foreach (var notebook in await _notebooks.ListAsync(new NotebooksSharedWithEmailSpecification(email.Value), cancellationToken))
            {
                if (notebook.OwnerId == user.Id) continue;
                foreach (var share in notebook.Shares.Where(s => s.Email == email).ToList())
                    notebook.RemoveShare(share.Id);
            }
        }

        // Scheduled tasks and their runs go with the user row (database cascade).
        _users.Remove(user);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        await DeleteFilesAsync(StorageKeys.CoverPrefix(user.Id));
        await DeleteFilesAsync(StorageKeys.OwnerPrefix(user.Id));
        return Result.Success();
    }

    /// <summary>The account is already gone by now, so a storage failure only leaves wasted space; it must not fail the delete.</summary>
    private async Task DeleteFilesAsync(string prefix)
    {
        try
        {
            await _storage.DeleteByPrefixAsync(prefix, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not delete the files under {Prefix} of a deleted account", prefix);
        }
    }
}
