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

    /// <summary>The longest a Pro plan can be given for.</summary>
    public const int MaxComplimentaryDays = 3650;

    /// <summary>When the Pro plan an admin gave this user ends, or null if none was given. The plan applies while this is in the future.</summary>
    public DateTimeOffset? ComplimentaryProUntil { get; private set; }

    /// <summary>
    /// Whether an admin made this user an admin by hand. A user whose address is on the <c>Admin:Emails</c> list is an admin because of the list
    /// (and stops being one when taken off it); one made an admin by hand stays one until an admin takes the role away.
    /// </summary>
    public bool AdminGrantedByHand { get; private set; }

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

    /// <summary>A throwaway account for trying the admin site. It has no email and no guest token, so nothing can sign in to it again or upgrade it.</summary>
    public static User CreateDemoAdmin()
    {
        var now = DateTimeOffset.UtcNow;
        return new User
        {
            Id = Guid.NewGuid(),
            AccountType = AccountType.Guest,
            Role = Role.DemoAdmin,
            Name = "Demo admin",
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    /// <summary>The owner of the app's own sample notebooks, with a fixed id. It has no email and no guest token, so nothing can sign in to it.</summary>
    public static User CreateSystem(Guid id, string name)
    {
        var now = DateTimeOffset.UtcNow;
        return new User
        {
            Id = id,
            AccountType = AccountType.Guest,
            Role = Role.System,
            Name = name,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    public bool IsDemo => Role == Role.DemoAdmin;

    /// <summary>
    /// Upgrades a guest to a Google account, keeping this same <see cref="Entity.Id"/>
    /// — so everything the guest created (notebooks...) stays linked to it.
    /// </summary>
    public void UpgradeToGoogle(string googleId, Email email, string? name, string? avatarUrl)
    {
        if (AccountType != AccountType.Guest || IsDemo || Role == Role.System) throw new DomainException(UserErrors.OnlyGuestsCanUpgrade);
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

    /// <summary>Makes the user an admin because their address is on the <c>Admin:Emails</c> list.</summary>
    public void PromoteToAdmin()
    {
        Role = Role.Admin;
        AdminGrantedByHand = false;
        Touch();
    }

    /// <summary>Makes the user an admin by an admin's choice. Only a Google account can be one: nothing promotes a guest.</summary>
    public void MakeAdminByHand()
    {
        if (AccountType != AccountType.Google) throw new DomainException(UserErrors.OnlyGoogleAccountsCanBeAdmin);

        Role = Role.Admin;
        AdminGrantedByHand = true;
        Touch();
    }

    public void DemoteToMember()
    {
        Role = Role.Member;
        AdminGrantedByHand = false;
        Touch();
    }

    /// <summary>Gives the user the Pro plan for <paramref name="days"/> days from <paramref name="now"/> (replacing any earlier grant), without paying. Only a Google account can use Pro.</summary>
    public void GrantComplimentaryPro(int days, DateTimeOffset now)
    {
        if (AccountType != AccountType.Google) throw new DomainException(UserErrors.OnlyGoogleAccountsCanHavePro);
        if (days < 1 || days > MaxComplimentaryDays) throw new DomainException(UserErrors.ComplimentaryDaysInvalid(MaxComplimentaryDays));

        ComplimentaryProUntil = now.AddDays(days).ToUniversalTime();
        Touch();
    }

    /// <summary>Takes back a Pro plan an admin gave, at once. Does nothing if none was given.</summary>
    public void RevokeComplimentaryPro()
    {
        if (ComplimentaryProUntil is null) return;

        ComplimentaryProUntil = null;
        Touch();
    }

    /// <summary>Whether an admin's gift of the Pro plan is running at <paramref name="now"/>.</summary>
    public bool HasComplimentaryPro(DateTimeOffset now) => ComplimentaryProUntil is { } until && until > now;

    /// <summary>The same question as <see cref="HasComplimentaryPro"/> as a query condition, so the database applies the very same rule.</summary>
    public static System.Linq.Expressions.Expression<Func<User, bool>> ComplimentaryProAt(DateTimeOffset now)
    {
        var at = now.ToUniversalTime();
        return user => user.ComplimentaryProUntil > at;
    }
}
