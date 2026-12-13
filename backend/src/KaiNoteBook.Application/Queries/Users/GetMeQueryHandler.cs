using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Users;

public sealed class GetMeQueryHandler : IRequestHandler<GetMeQuery, MeDto?>
{
    private readonly IRepository<User> _users;

    public GetMeQueryHandler(IRepository<User> users)
    {
        _users = users;
    }

    public async Task<MeDto?> Handle(GetMeQuery request, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        return user is null ? null : MeDto.From(user);
    }
}
