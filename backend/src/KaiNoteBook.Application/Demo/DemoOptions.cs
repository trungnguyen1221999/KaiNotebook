namespace KaiNoteBook.Application.Demo;

/// <summary>The admin demo: a button that signs a visitor in to the admin site with a throwaway account. Set under "Demo" in appsettings.json.</summary>
public sealed class DemoOptions
{
    /// <summary>Whether the demo button works. Turn it off where real money or real users are at stake.</summary>
    public bool AdminEnabled { get; set; }

    /// <summary>How long a demo account lives before it and what it made are deleted.</summary>
    public int SessionHours { get; set; }

    /// <summary>The most page templates one demo account may make.</summary>
    public int MaxTemplates { get; set; }

    /// <summary>How often the background service looks for demo accounts that have lived their session.</summary>
    public int CleanupMinutes { get; set; }

    public TimeSpan Session => TimeSpan.FromHours(SessionHours);

    /// <summary>Refuses numbers that make no sense, so a typo in appsettings.json stops the app at start.</summary>
    public void Validate()
    {
        if (CleanupMinutes < 1) throw new InvalidOperationException("Demo:CleanupMinutes must be at least 1.");
        if (SessionHours < 0) throw new InvalidOperationException("Demo:SessionHours can't be negative.");
        if (MaxTemplates < 0) throw new InvalidOperationException("Demo:MaxTemplates can't be negative.");
        if (AdminEnabled && SessionHours < 1) throw new InvalidOperationException("Demo:SessionHours must be at least 1 while Demo:AdminEnabled is on.");
    }
}
