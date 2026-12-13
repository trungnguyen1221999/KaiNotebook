using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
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
    private readonly IFileStorage _storage;
    private readonly EntitlementService _entitlements;

    public CreateNotebookCommandHandler(IRepository<Notebook> notebooks, IRepository<Page> pages, IUnitOfWork unitOfWork, IFileStorage storage, EntitlementService entitlements)
    {
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
        _storage = storage;
        _entitlements = entitlements;
    }

    public async Task<Result<NotebookDto>> Handle(CreateNotebookCommand request, CancellationToken cancellationToken)
    {
        var allowed = await _entitlements.CheckCanCreateNotebookAsync(request.OwnerId, cancellationToken);
        if (allowed.IsFailure) return Result.Failure<NotebookDto>(allowed.Error!);

        if (request.CoverImageKey is { } coverKey && await CheckCoverUploadAsync(request.OwnerId, coverKey, cancellationToken) is { } problem)
            return Result.Failure<NotebookDto>(problem);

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

            return Result.Success(await NotebookDtoFactory.CreateAsync(_storage, notebook, cancellationToken));
        }
        catch (DomainException ex)
        {
            return Result.Failure<NotebookDto>(ex.Message);
        }
    }

    /// <summary>
    /// A custom cover must be a key this user was issued, and the upload must have landed intact.
    /// Returns the problem to report, or null when it's fine (an unacceptable upload is deleted).
    /// </summary>
    private async Task<string?> CheckCoverUploadAsync(Guid ownerId, string coverKey, CancellationToken cancellationToken)
    {
        if (!StorageKeys.IsCoverKeyOf(ownerId, coverKey)) return NotebookApplicationErrors.CoverKeyInvalid;

        var info = await _storage.GetInfoAsync(coverKey, cancellationToken);
        if (info is null) return NotebookApplicationErrors.CoverNotUploaded;
        if (info.Size > StorageKeys.CoverMaxBytes || !StorageKeys.CoverTypes.ContainsKey(info.ContentType))
        {
            await _storage.DeleteAsync(coverKey, cancellationToken);
            return NotebookApplicationErrors.CoverRejected;
        }

        return null;
    }
}
