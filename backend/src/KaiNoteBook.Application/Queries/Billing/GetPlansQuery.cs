using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Billing;

/// <summary>What each plan includes and costs, for anyone (the landing and pricing pages).</summary>
public sealed record GetPlansQuery : IRequest<PlansDto>;

public sealed class GetPlansQueryHandler : IRequestHandler<GetPlansQuery, PlansDto>
{
    private readonly PlanCatalog _plans;

    public GetPlansQueryHandler(PlanCatalog plans)
    {
        _plans = plans;
    }

    public Task<PlansDto> Handle(GetPlansQuery request, CancellationToken cancellationToken) => Task.FromResult(PlansDto.From(_plans));
}
