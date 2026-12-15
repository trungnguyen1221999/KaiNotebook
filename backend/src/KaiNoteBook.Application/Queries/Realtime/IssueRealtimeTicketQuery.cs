using KaiNoteBook.Application.Common.Interfaces;
using MediatR;

namespace KaiNoteBook.Application.Queries.Realtime;

/// <summary>What the browser needs to open a realtime connection: a short-lived ticket and when it stops working.</summary>
public sealed record RealtimeTicketDto(string Ticket, DateTimeOffset ExpiresAt);

/// <summary>A ticket for the signed-in user's realtime connection (their own notifications, or, for an admin, the Live View).</summary>
public sealed record IssueRealtimeTicketQuery(Guid UserId) : IRequest<RealtimeTicketDto>;

public sealed class IssueRealtimeTicketQueryHandler : IRequestHandler<IssueRealtimeTicketQuery, RealtimeTicketDto>
{
    private readonly IRealtimeTicketService _tickets;

    public IssueRealtimeTicketQueryHandler(IRealtimeTicketService tickets)
    {
        _tickets = tickets;
    }

    public Task<RealtimeTicketDto> Handle(IssueRealtimeTicketQuery request, CancellationToken cancellationToken)
    {
        var ticket = _tickets.Issue(request.UserId, out var expiresAt);
        return Task.FromResult(new RealtimeTicketDto(ticket, expiresAt));
    }
}
