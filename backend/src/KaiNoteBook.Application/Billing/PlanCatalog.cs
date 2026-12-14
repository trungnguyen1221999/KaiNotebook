namespace KaiNoteBook.Application.Billing;

/// <summary>What one plan includes; a null limit is unlimited. Set under "Plans" in appsettings.json.</summary>
public sealed class PlanLimits
{
    /// <summary>Most notebooks a user may own.</summary>
    public int? Notebooks { get; set; }

    /// <summary>AI uses (a chat message, an Explain, a voice-note session) in each monthly period.</summary>
    public int? AiUsesPerMonth { get; set; }

    /// <summary>Most scheduled tasks that may exist at once.</summary>
    public int Tasks { get; set; }
}

/// <summary>The plans' limits and price. The defaults here are used for anything left out of appsettings.json.</summary>
public sealed class PlanOptions
{
    public PlanLimits Free { get; set; } = new() { Notebooks = 5, AiUsesPerMonth = 20, Tasks = 2 };

    public PlanLimits Paid { get; set; } = new() { Notebooks = null, AiUsesPerMonth = null, Tasks = 50 };

    /// <summary>The paid plan's price in US dollars per month, for display. The amount actually charged is set in the payment provider.</summary>
    public decimal PaidPriceUsd { get; set; } = 29.99m;

    /// <summary>Refuses a limit that makes no sense, so a typo in appsettings.json stops the app at start instead of locking users out.</summary>
    public void Validate()
    {
        foreach (var (name, limits) in new[] { ("Free", Free), ("Paid", Paid) })
        {
            if (limits.Notebooks is < 1) throw new InvalidOperationException($"Plans:{name}:Notebooks must be at least 1, or left out for unlimited.");
            if (limits.AiUsesPerMonth is < 1) throw new InvalidOperationException($"Plans:{name}:AiUsesPerMonth must be at least 1, or left out for unlimited.");
            if (limits.Tasks < 0) throw new InvalidOperationException($"Plans:{name}:Tasks can't be negative.");
        }

        if (PaidPriceUsd < 0) throw new InvalidOperationException("Plans:PaidPriceUsd can't be negative.");
    }
}

/// <summary>Which limits apply to a plan. The numbers come from <see cref="PlanOptions"/> (appsettings.json), not from code.</summary>
public sealed class PlanCatalog
{
    private readonly PlanOptions _options;

    public PlanCatalog(PlanOptions options)
    {
        options.Validate();
        _options = options;
    }

    public PlanLimits For(Domain.Billing.Plan plan) => plan == Domain.Billing.Plan.Paid ? _options.Paid : _options.Free;

    public decimal PaidPriceUsd => _options.PaidPriceUsd;
}
