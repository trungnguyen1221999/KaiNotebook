namespace KaiNoteBook.Application.Billing;

/// <summary>What one plan includes; a null limit is unlimited. Set under "Plans" in appsettings.json.</summary>
public sealed class PlanLimits
{
    /// <summary>Most notebooks a user may own.</summary>
    public int? Notebooks { get; set; }

    /// <summary>AI uses (a chat message, an Explain, a voice-note session) in each monthly period.</summary>
    public int? AiUsesPerMonth { get; set; }

    /// <summary>Scheduled task runs (scheduled or started with "Run now") in each monthly period.</summary>
    public int? TaskRunsPerMonth { get; set; }
}

/// <summary>The plans' limits and price. The defaults here are used for anything left out of appsettings.json.</summary>
public sealed class PlanOptions
{
    public PlanLimits Free { get; set; } = new() { Notebooks = 5, AiUsesPerMonth = 20, TaskRunsPerMonth = 10 };

    public PlanLimits Paid { get; set; } = new() { Notebooks = null, AiUsesPerMonth = null, TaskRunsPerMonth = 250 };

    /// <summary>The paid plan's price per month in <see cref="Currency"/>, for display. The amount actually charged is set in the payment provider.</summary>
    public decimal PaidPrice { get; set; } = 29.99m;

    /// <summary>The currency of <see cref="PaidPrice"/>, as a three-letter ISO 4217 code.</summary>
    public string Currency { get; set; } = "EUR";

    /// <summary>How many days after a failed payment the paid plan keeps working while the payment is retried, before the account goes back to Free.</summary>
    public int PastDueGraceDays { get; set; } = 3;

    /// <summary>Refuses a limit that makes no sense, so a typo in appsettings.json stops the app at start instead of locking users out.</summary>
    public void Validate()
    {
        foreach (var (name, limits) in new[] { ("Free", Free), ("Paid", Paid) })
        {
            if (limits.Notebooks is < 1) throw new InvalidOperationException($"Plans:{name}:Notebooks must be at least 1, or left out for unlimited.");
            if (limits.AiUsesPerMonth is < 1) throw new InvalidOperationException($"Plans:{name}:AiUsesPerMonth must be at least 1, or left out for unlimited.");
            if (limits.TaskRunsPerMonth is < 1) throw new InvalidOperationException($"Plans:{name}:TaskRunsPerMonth must be at least 1, or left out for unlimited.");
        }

        if (PaidPrice < 0) throw new InvalidOperationException("Plans:PaidPrice can't be negative.");
        if (Currency.Length != 3 || !Currency.All(char.IsAsciiLetter)) throw new InvalidOperationException("Plans:Currency must be a three-letter code such as EUR.");
        if (PastDueGraceDays < 0) throw new InvalidOperationException("Plans:PastDueGraceDays can't be negative.");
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

    public decimal PaidPrice => _options.PaidPrice;

    public string Currency => _options.Currency.ToUpperInvariant();

    public TimeSpan PastDueGrace => TimeSpan.FromDays(_options.PastDueGraceDays);
}
