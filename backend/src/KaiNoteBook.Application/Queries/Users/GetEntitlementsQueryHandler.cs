using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Users;

public sealed class GetEntitlementsQueryHandler : IRequestHandler<GetEntitlementsQuery, EntitlementsDto?>
{
    private readonly EntitlementService _entitlements;

    public GetEntitlementsQueryHandler(EntitlementService entitlements)
    {
        _entitlements = entitlements;
    }

    public Task<EntitlementsDto?> Handle(GetEntitlementsQuery request, CancellationToken cancellationToken) =>
        _entitlements.GetAsync(request.UserId, cancellationToken);
}
