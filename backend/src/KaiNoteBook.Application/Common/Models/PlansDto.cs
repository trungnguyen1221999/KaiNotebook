using KaiNoteBook.Application.Billing;

namespace KaiNoteBook.Application.Common.Models;

public sealed record PlanLimitsDto(int? Notebooks, int? AiUsesPerMonth, int? TaskRunsPerMonth)
{
    public static PlanLimitsDto From(PlanLimits limits) => new(limits.Notebooks, limits.AiUsesPerMonth, limits.TaskRunsPerMonth);
}

/// <summary>What the plans include and cost, so the pages show the numbers the backend enforces. A null limit is unlimited. The price is per month in <paramref name="Currency"/> (an ISO 4217 code such as EUR).</summary>
public sealed record PlansDto(PlanLimitsDto Free, PlanLimitsDto Paid, decimal PaidPrice, string Currency)
{
    public static PlansDto From(PlanCatalog catalog) => new(
        PlanLimitsDto.From(catalog.For(Domain.Billing.Plan.Free)),
        PlanLimitsDto.From(catalog.For(Domain.Billing.Plan.Paid)),
        catalog.PaidPrice,
        catalog.Currency);
}
