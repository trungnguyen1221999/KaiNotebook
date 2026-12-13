using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Errors;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Domain.Users.Entities;

/// <summary>
/// Someone using the app — signed in with Google, or as a guest with no
/// account at all. A guest can later upgrade to a Google account, keeping
/// the same <see cref="Entity.Id"/> (and so keeping everything they created
/// as a guest, e.g. their notebooks, which reference this id).
/// </summary>
public sealed class User : AuditableEntity
{
    public AccountType AccountType { get; private set; }
    public Role Role { get; private set; }
    public string? Name { get; private set; }

    /// <summary>Google's stable "sub" claim — never the email, which can change.</summary>
    public string? GoogleId { get; private set; }

    public Email? Email { get; private set; }
    public string? AvatarUrl { get; private set; }

    /// <summary>
    /// Stored client-side (e.g. localStorage), so a guest's browser can
    /// reclaim this same account on a later visit. Cleared once upgraded to Google.
    /// </summary>
    public string? GuestToken { get; private set; }

    /// <summary>Whether to email this user when someone shares a notebook with them.</summary>
    public bool NotifyOnShare { get; private set; } = true;

    /// <summary>The master switch for emailing the result of their scheduled tasks; off overrides each task's own setting.</summary>
    public bool NotifyOnTaskRun { get; private set; } = true;

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private User() { }
#pragma warning restore CS8618

    public static User CreateFromGoogle(string googleId, Email email, string? name, string? avatarUrl)
    {
        if (string.IsNullOrWhiteSpace(googleId)) throw new DomainException(UserErrors.GoogleIdRequired);

        var now = DateTimeOffset.UtcNow;
        return new User
        {
            Id = Guid.NewGuid(),
            AccountType = AccountType.Google,
            Role = Role.Member,
            Name = name?.Trim(),
            GoogleId = googleId.Trim(),
            Email = email,
            AvatarUrl = avatarUrl?.Trim(),
            GuestToken = null,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    public static User CreateGuest()
    {
        var now = DateTimeOffset.UtcNow;
        return new User
        {
            Id = Guid.NewGuid(),
            AccountType = AccountType.Guest,
            Role = Role.Member,
            GuestToken = Guid.NewGuid().ToString("N"),
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    /// <summary>
    /// Upgrades a guest to a Google account, keeping this same <see cref="Entity.Id"/>
    /// — so everything the guest created (notebooks...) stays linked to it.
    /// </summary>
    public void UpgradeToGoogle(string googleId, Email email, string? name, string? avatarUrl)
    {
        if (AccountType != AccountType.Guest) throw new DomainException(UserErrors.OnlyGuestsCanUpgrade);
        if (string.IsNullOrWhiteSpace(googleId)) throw new DomainException(UserErrors.GoogleIdRequired);

        AccountType = AccountType.Google;
        GoogleId = googleId.Trim();
        Email = email;
        Name = name?.Trim();
        AvatarUrl = avatarUrl?.Trim();
        GuestToken = null;
        Touch();
    }

    /// <summary>Refreshes the profile from Google on each sign-in, since the name/avatar there may have changed.</summary>
    public void UpdateGoogleProfile(string? name, string? avatarUrl)
    {
        if (AccountType != AccountType.Google) throw new DomainException(UserErrors.OnlyGoogleAccountsHaveProfile);

        Name = name?.Trim();
        AvatarUrl = avatarUrl?.Trim();
        Touch();
    }

    public void SetNotificationPreferences(bool? notifyOnShare, bool? notifyOnTaskRun)
    {
        NotifyOnShare = notifyOnShare ?? NotifyOnShare;
        NotifyOnTaskRun = notifyOnTaskRun ?? NotifyOnTaskRun;
        Touch();
    }

    public void PromoteToAdmin()
    {
        Role = Role.Admin;
        Touch();
    }

    public void DemoteToMember()
    {
        Role = Role.Member;
        Touch();
    }
}
