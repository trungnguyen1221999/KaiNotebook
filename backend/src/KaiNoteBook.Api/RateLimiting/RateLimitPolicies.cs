namespace KaiNoteBook.Api.RateLimiting;

/// <summary>
/// The names of the rate-limit policies, used on controller actions with <c>[EnableRateLimiting(...)]</c>. The limits
/// themselves are in <see cref="RateLimitingExtensions"/>.
/// </summary>
public static class RateLimitPolicies
{
    /// <summary>Anything that asks the AI: a chat message, an Explain, starting a voice session.</summary>
    public const string Ai = "ai";

    /// <summary>Making things: a notebook, a task, an upload.</summary>
    public const string Create = "create";

    /// <summary>Inviting people by email, which sends email to strangers.</summary>
    public const string Invite = "invite";

    /// <summary>One spoken phrase sent for transcription; a recording sends many.</summary>
    public const string Transcribe = "transcribe";

    /// <summary>Reading the text of an attached document.</summary>
    public const string Documents = "documents";

    /// <summary>Starting a scheduled task's run by hand.</summary>
    public const string RunTask = "run-task";

    /// <summary>Signing in, which anyone can call without an account.</summary>
    public const string SignIn = "sign-in";

    /// <summary>The site's tracker reporting page views and heartbeats, which anyone can call without an account.</summary>
    public const string Track = "track";
}
