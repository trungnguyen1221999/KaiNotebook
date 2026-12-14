using KaiNoteBook.Domain.Billing;

namespace KaiNoteBook.Application.Common.Models;

public sealed record UsageDto(int Used, int? Limit);

public sealed record AiUsageDto(int Used, int? Limit, DateTimeOffset? ResetsAt);

/// <summary>A user's plan, what it allows, and how much of it they have used.</summary>
/// <param name="Complimentary">The paid plan is granted without paying (an admin).</param>
/// <param name="CanUseAi">Guests have to sign in with Google before they can use AI.</param>
/// <param name="Plans">What each plan includes and costs, from the same settings the limits come from.</param>
public sealed record EntitlementsDto(
    Plan Plan,
    bool Complimentary,
    bool CanUseAi,
    AiUsageDto Ai,
    UsageDto Notebooks,
    UsageDto Tasks,
    PlansDto Plans);
