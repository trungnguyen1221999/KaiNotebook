namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// Hosting platforms hand out a database address as a URL (<c>postgresql://user:password@host:5432/name?sslmode=require</c>), while Npgsql
/// wants <c>Host=...;Username=...</c>. This turns the first form into the second so the platform's value can be pasted in as it is; a value
/// already in Npgsql's form is returned untouched.
/// </summary>
public static class PostgresConnectionString
{
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        if (!value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) && !value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)) return value;

        var uri = new Uri(value);
        var parts = new List<string> { $"Host={uri.Host}" };
        if (!uri.IsDefaultPort) parts.Add($"Port={uri.Port}");

        var database = Uri.UnescapeDataString(uri.AbsolutePath.Trim('/'));
        if (database.Length > 0) parts.Add($"Database={database}");

        if (uri.UserInfo.Length > 0)
        {
            var user = uri.UserInfo.Split(':', 2);
            parts.Add($"Username={Uri.UnescapeDataString(user[0])}");
            if (user.Length == 2) parts.Add($"Password={Uri.UnescapeDataString(user[1])}");
        }

        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var keyValue = pair.Split('=', 2);
            if (!keyValue[0].Equals("sslmode", StringComparison.OrdinalIgnoreCase) || keyValue.Length != 2) continue;

            // Like libpq, "require" means encrypt without checking who signed the certificate; "disable" and "prefer" are Npgsql's own words.
            switch (keyValue[1].ToLowerInvariant())
            {
                case "require":
                case "verify-ca":
                case "verify-full":
                    parts.Add("SSL Mode=Require");
                    if (keyValue[1].Equals("require", StringComparison.OrdinalIgnoreCase)) parts.Add("Trust Server Certificate=true");
                    break;
                case "disable":
                    parts.Add("SSL Mode=Disable");
                    break;
            }
        }

        return string.Join(';', parts);
    }
}
