namespace KaiNoteBook.Api.RateLimiting;

/// <summary>At most <see cref="Permits"/> calls in each window of <see cref="WindowSeconds"/> seconds.</summary>
public sealed class RateLimitRule
{
    public int Permits { get; set; }

    public int WindowSeconds { get; set; }

    public RateLimitRule()
    {
    }

    public RateLimitRule(int permits, int windowSeconds)
    {
        Permits = permits;
        WindowSeconds = windowSeconds;
    }

    public TimeSpan Window => TimeSpan.FromSeconds(WindowSeconds);
}

/// <summary>
/// How fast one client may call the API. Set under "RateLimiting" in appsettings.json; the defaults here are used for
/// anything left out. A caller is the signed-in user, or the network address when there is no user.
/// </summary>
public sealed class RateLimitingOptions
{
    /// <summary>Turns all rate limiting off (for example in a load test).</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Everything one caller may call, whatever it is.</summary>
    public RateLimitRule AnyRequest { get; set; } = new(600, 60);

    /// <summary>A chat message, an Explain, or starting a voice session.</summary>
    public RateLimitRule Ai { get; set; } = new(20, 60);

    /// <summary>Making a notebook, a task or an upload.</summary>
    public RateLimitRule Create { get; set; } = new(30, 60);

    /// <summary>One spoken phrase sent for transcription; a recording sends many.</summary>
    public RateLimitRule Transcribe { get; set; } = new(60, 60);

    /// <summary>Reading the text of an attached document.</summary>
    public RateLimitRule Documents { get; set; } = new(30, 60);

    /// <summary>Starting a task's run by hand.</summary>
    public RateLimitRule RunTask { get; set; } = new(10, 60);

    /// <summary>Signing in, which anyone can call without an account.</summary>
    public RateLimitRule SignIn { get; set; } = new(30, 60);

    /// <summary>Inviting people by email, which sends email to strangers (each call may invite many people).</summary>
    public RateLimitRule Invite { get; set; } = new(10, 3600);

    /// <summary>The tracker's page views and heartbeats (one about every 30 seconds while a tab is open).</summary>
    public RateLimitRule Track { get; set; } = new(120, 60);

    /// <summary>New guest accounts one network address may create.</summary>
    public RateLimitRule GuestSignupPerClient { get; set; } = new(5, 3600);

    /// <summary>New guest accounts all addresses together may create.</summary>
    public RateLimitRule GuestSignupInTotal { get; set; } = new(1000, 3600);

    /// <summary>Refuses a rule that makes no sense, so a typo in appsettings.json stops the app at start instead of blocking everyone.</summary>
    public void Validate()
    {
        foreach (var (name, rule) in Rules())
        {
            if (rule.Permits < 1) throw new InvalidOperationException($"RateLimiting:{name}:Permits must be at least 1.");
            if (rule.WindowSeconds < 1) throw new InvalidOperationException($"RateLimiting:{name}:WindowSeconds must be at least 1.");
        }
    }

    private IEnumerable<(string Name, RateLimitRule Rule)> Rules() =>
    [
        (nameof(AnyRequest), AnyRequest),
        (nameof(Ai), Ai),
        (nameof(Create), Create),
        (nameof(Transcribe), Transcribe),
        (nameof(Documents), Documents),
        (nameof(RunTask), RunTask),
        (nameof(SignIn), SignIn),
        (nameof(Invite), Invite),
        (nameof(Track), Track),
        (nameof(GuestSignupPerClient), GuestSignupPerClient),
        (nameof(GuestSignupInTotal), GuestSignupInTotal),
    ];
}
