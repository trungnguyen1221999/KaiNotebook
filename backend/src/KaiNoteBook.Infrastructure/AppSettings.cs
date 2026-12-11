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
}
