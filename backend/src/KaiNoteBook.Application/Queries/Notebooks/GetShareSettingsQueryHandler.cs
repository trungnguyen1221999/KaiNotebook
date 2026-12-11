using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

public sealed class GetShareSettingsQueryHandler : IRequestHandler<GetShareSettingsQuery, ShareSettingsDto?>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<User> _users;

    public GetShareSettingsQueryHandler(IRepository<Notebook> notebooks, IRepository<User> users)
    {
        _notebooks = notebooks;
        _users = users;
    }

    public async Task<ShareSettingsDto?> Handle(GetShareSettingsQuery request, CancellationToken cancellationToken)
    {
        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        if (notebook is null || notebook.OwnerId != request.RequestingUserId) return null;

        var owner = await _users.FindByIdAsync(notebook.OwnerId, cancellationToken);
        var emails = notebook.Shares.Select(s => s.Email.Value).ToList();
        var profiles = emails.Count > 0
            ? (await _users.ListAsync(new UsersByEmailsSpecification(emails), cancellationToken)).ToDictionary(u => u.Email!.Value)
            : new Dictionary<string, User>();

        var people = notebook.Shares.Select(s =>
        {
            profiles.TryGetValue(s.Email.Value, out var profile);
            return new SharePersonDto(s.Email.Value, s.Role, profile?.Name, profile?.AvatarUrl);
        }).ToList();

        return new ShareSettingsDto(
            notebook.LinkAccess,
            new NotebookOwnerDto(owner?.Email?.Value, owner?.Name, owner?.AvatarUrl),
            people);
    }
}
