using KaiNoteBook.Domain.Billing;

namespace KaiNoteBook.Application.Billing;

/// <summary>What a plan includes; a null limit is unlimited.</summary>
public sealed record PlanLimits(int? Notebooks, int? AiUses, int Tasks);

public static class PlanCatalog
{
    /// <summary>AI uses (a chat message, an Explain, a voice-note session) per period; the period starts over on the account's monthly anniversary.</summary>
    public static readonly PlanLimits Free = new(Notebooks: 5, AiUses: 20, Tasks: 2);

    public static readonly PlanLimits Paid = new(Notebooks: null, AiUses: null, Tasks: 50);

    public static PlanLimits For(Plan plan) => plan == Plan.Paid ? Paid : Free;
}
