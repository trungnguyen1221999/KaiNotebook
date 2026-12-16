using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Demo;

/// <summary>
/// Hides emails and keys from the admin demo. Every admin answer that can hold one passes through here on its way out, so a new use case can't
/// forget it. A request from anyone else is untouched.
/// </summary>
public sealed class DemoPrivacyBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    private readonly IDemoSession _session;

    public DemoPrivacyBehavior(IDemoSession session)
    {
        _session = session;
    }

    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (!_session.IsDemo) return await next(cancellationToken);

        var response = await next(cancellationToken);
        object? hidden = response switch
        {
            PagedDto<AdminUserRowDto> page => page with { Items = [.. page.Items.Select(u => u.Hide())] },
            AdminUserDto user => user.Hide(),
            AdminRevenueDto revenue => revenue with
            {
                Subscriptions = [.. revenue.Subscriptions.Select(s => s.Hide())],
                RecentPayments = [.. revenue.RecentPayments.Select(p => p.Hide())],
            },
            IReadOnlyList<AuditEntryDto> audit => audit.Select(e => e.Hide()).ToList(),
            IntegrationsDto integrations => integrations with
            {
                Services = [.. integrations.Services.Select(s => s.Hide())],
                RecentChanges = [.. integrations.RecentChanges.Select(e => e.Hide())],
            },
            _ => response,
        };
        return (TResponse)hidden!;
    }
}
