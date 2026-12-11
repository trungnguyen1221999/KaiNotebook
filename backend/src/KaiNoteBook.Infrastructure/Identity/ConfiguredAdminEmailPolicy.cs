using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Infrastructure.Identity;

/// <summary>Reads the configured admin email list (see <see cref="AppSettings.Admin.Emails"/>).</summary>
public sealed class ConfiguredAdminEmailPolicy : IAdminEmailPolicy
{
    private readonly HashSet<string> _adminEmails;

    public ConfiguredAdminEmailPolicy(IConfiguration configuration)
    {
        _adminEmails = configuration
            .GetSection(AppSettings.Admin.Emails)
            .Get<string[]>()
            ?.Select(e => e.Trim().ToLowerInvariant())
            .ToHashSet()
            ?? [];
    }

    public bool IsAdminEmail(Email email) => _adminEmails.Contains(email.Value);
}
