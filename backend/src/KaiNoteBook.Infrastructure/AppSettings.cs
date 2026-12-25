namespace KaiNoteBook.Infrastructure;

/// <summary>
/// Central place for configuration key names (appsettings.json, user secrets,
/// environment variables) — a typo here is a compile error instead of a
/// silent null at runtime. Add a nested class per config section as new
/// settings (JWT, email provider, storage...) come in, instead of scattering
/// string literals across the codebase.
/// </summary>
public static class AppSettings
{
    /// <summary>Keys under the "ConnectionStrings" section.</summary>
    public static class ConnectionStrings
    {
        /// <summary>The app's normal (pooled) database connection.</summary>
        public const string Default = "DefaultConnection";

        /// <summary>A direct (non-pooled) connection, used for EF Core migrations.</summary>
        public const string Migrations = "MigrationsConnection";
    }

    /// <summary>Keys under the "Admin" section.</summary>
    public static class Admin
    {
        /// <summary>
        /// Emails that get auto-promoted to <see cref="Domain.Users.ValueObjects.Role.Admin"/>
        /// on sign-in. Not a secret — just a list of addresses, safe to commit.
        /// </summary>
        public const string Emails = "Admin:Emails";
    }

    /// <summary>Keys under the "Jwt" section — all secret, must come from user secrets/environment variables.</summary>
    public static class Jwt
    {
        /// <summary>Symmetric signing key (HMAC-SHA256). A real secret — never commit a value for this.</summary>
        public const string Secret = "Jwt:Secret";

        public const string Issuer = "Jwt:Issuer";
        public const string Audience = "Jwt:Audience";

        /// <summary>How long an issued token is valid for, in minutes.</summary>
        public const string ExpiryMinutes = "Jwt:ExpiryMinutes";
    }

    /// <summary>Keys under the "Authentication:Google" section.</summary>
    public static class GoogleAuthentication
    {
        public const string ClientId = "Authentication:Google:ClientId";

        /// <summary>A real secret — never commit a value for this.</summary>
        public const string ClientSecret = "Authentication:Google:ClientSecret";
    }

    /// <summary>Keys under the "SendGrid" section.</summary>
    public static class SendGrid
    {
        /// <summary>A real secret — never commit a value for this. Without it, emails are only logged.</summary>
        public const string ApiKey = "SendGrid:ApiKey";

        /// <summary>The verified sender address emails go out from.</summary>
        public const string FromEmail = "SendGrid:FromEmail";

        public const string FromName = "SendGrid:FromName";
    }

    /// <summary>Keys under the "FishAudio" section — speech-to-text for voice notes.</summary>
    public static class FishAudio
    {
        /// <summary>A real secret — never commit a value for this. Without it, voice notes are reported as not configured.</summary>
        public const string ApiKey = "FishAudio:ApiKey";

        /// <summary>The speech-to-text model; defaults to <c>transcribe-2-pro</c>.</summary>
        public const string Model = "FishAudio:Model";
    }

    /// <summary>Keys under the "Gemini" section — the AI model behind the notebook assistant.</summary>
    public static class Gemini
    {
        /// <summary>A real secret — never commit a value for this. Without it, AI features are reported as not configured.</summary>
        public const string ApiKey = "Gemini:ApiKey";

        /// <summary>Defaults to Google's OpenAI-compatible endpoint.</summary>
        public const string BaseUrl = "Gemini:BaseUrl";

        /// <summary>
        /// The one model every AI feature uses. Change it here (or in appsettings/user secrets) to switch models;
        /// the default is a cheap, quick "flash-lite" model.
        /// </summary>
        public const string Model = "Gemini:Model";
    }

    /// <summary>Keys under the "S3" section — the bucket that holds users' files. The access keys are real secrets.</summary>
    public static class S3
    {
        public const string Endpoint = "S3:Endpoint";
        public const string Region = "S3:Region";
        public const string Bucket = "S3:Bucket";
        public const string AccessKeyId = "S3:AccessKeyId";

        /// <summary>A real secret — never commit a value for this.</summary>
        public const string SecretAccessKey = "S3:SecretAccessKey";
    }

    /// <summary>Keys under the "Tavily" section: web search for the AI.</summary>
    public static class Tavily
    {
        /// <summary>A real secret, never commit a value for this. Without it, the AI can't search the web.</summary>
        public const string ApiKey = "Tavily:ApiKey";
    }

    /// <summary>Keys under the "YouTube" section: video search for the AI (YouTube Data API v3).</summary>
    public static class YouTube
    {
        /// <summary>A real secret, never commit a value for this. Without it, the AI can't search YouTube.</summary>
        public const string ApiKey = "YouTube:ApiKey";
    }

    /// <summary>Keys under the "Stripe" section: taking payment for the paid plan (use Stripe's test keys while demoing).</summary>
    public static class Stripe
    {
        /// <summary>A real secret, never commit a value for this. The key starting <c>sk_test_</c> (test mode) or <c>sk_live_</c>. Without it, payments are off.</summary>
        public const string SecretKey = "Stripe:SecretKey";

        /// <summary>The id of the Stripe Price the paid plan charges (<c>price_...</c>). Without it, payments are off.</summary>
        public const string PriceId = "Stripe:PriceId";

        /// <summary>A secret (<c>whsec_...</c>) that signs the notifications Stripe sends to <c>/api/billing/webhook</c>. Without it they are refused.</summary>
        public const string WebhookSecret = "Stripe:WebhookSecret";
    }

    /// <summary>Keys under the "Integrations" section: the admin site's editor for outside services' keys and models.</summary>
    public static class Integrations
    {
        /// <summary>
        /// A real secret, never commit a value for this. 32 random bytes written as base64; the key that encrypts the keys an admin saves
        /// in the database. Without it, only the configuration's keys can be used and secrets can't be saved from the admin site.
        /// </summary>
        public const string MasterKey = "Integrations:MasterKey";
    }

    /// <summary>Keys under the "Analytics" section: counting visitors for the admin's Live View and traffic reports.</summary>
    public static class Analytics
    {
        /// <summary>The section holding <c>RetentionDays</c>.</summary>
        public const string Section = "Analytics";

        /// <summary>A real secret, never commit a value for this. An IPinfo token (ipinfo.io); it turns a visitor's address into a country and city. Without it, visits are counted without a place.</summary>
        public const string IpInfoToken = "Analytics:IpInfoToken";
    }

    /// <summary>Keys under the "Scheduler" section: the background service that runs scheduled tasks.</summary>
    public static class Scheduler
    {
        /// <summary>The section holding <c>MinIntervalMinutes</c>, <c>RunBudgetMinutes</c>, <c>TickSeconds</c>, <c>MaxParallelRuns</c> and <c>StaleAfterMinutes</c>.</summary>
        public const string Section = "Scheduler";

        /// <summary>Set to false to stop this instance from starting scheduled tasks (they still can be created and edited). Defaults to true.</summary>
        public const string Enabled = "Scheduler:Enabled";
    }

    /// <summary>Keys under the "Database" section.</summary>
    public static class Database
    {
        /// <summary>Set to true to apply pending migrations when the API starts. Off by default: see <c>DatabaseSetup</c>.</summary>
        public const string MigrateOnStart = "Database:MigrateOnStart";
    }

    /// <summary>Keys under the "Demo" section: the admin demo (a button that signs a visitor in with a throwaway account).</summary>
    public static class Demo
    {
        /// <summary>The section holding <c>AdminEnabled</c>, <c>SessionHours</c>, <c>MaxTemplates</c> and <c>CleanupMinutes</c>.</summary>
        public const string Section = "Demo";
    }

    /// <summary>Keys under the "Plans" section: what the Free and Paid plans include, and the paid plan's price.</summary>
    public static class Plans
    {
        public const string Section = "Plans";
    }

    /// <summary>Keys under the "RateLimiting" section: limits on how fast one client can call the API.</summary>
    public static class RateLimiting
    {
        /// <summary>The section holding <c>Enabled</c> and one rule (<c>Permits</c>, <c>WindowSeconds</c>) per kind of call.</summary>
        public const string Section = "RateLimiting";
    }

    /// <summary>Keys under the "Frontend" section.</summary>
    public static class Frontend
    {
        /// <summary>Where the Google sign-in callback redirects the browser back to, with the issued token.</summary>
        public const string CallbackUrl = "Frontend:CallbackUrl";

        /// <summary>The frontend's origin (scheme + host + port, no path) — allowed through CORS.</summary>
        public const string Origin = "Frontend:Origin";

        /// <summary>More frontend origins allowed through CORS (a list), for example <c>http://localhost:3000</c> so a local frontend can use a deployed API.</summary>
        public const string AllowedOrigins = "Frontend:AllowedOrigins";
    }
}
