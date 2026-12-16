namespace KaiNoteBook.Application.Commands.Admin;

/// <summary>What the admin audit log calls each admin action, so a page can group and find them.</summary>
public static class AdminAuditActions
{
    public const string ProGranted = "user.pro_granted";
    public const string ProRevoked = "user.pro_revoked";
    public const string RoleChanged = "user.role_changed";
    public const string UserDeleted = "user.deleted";
    public const string TemplateCreated = "template.created";
    public const string TemplateUpdated = "template.updated";
    public const string TemplatePublished = "template.published";
    public const string TemplateUnpublished = "template.unpublished";
    public const string TemplateDeleted = "template.deleted";
}

/// <summary>Messages for admin actions on users, safe to show the admin.</summary>
public static class AdminActionErrors
{
    public const string CannotChangeOwnRole = "You can't change your own role. Ask another admin.";
    public const string AdminFromList = "This address is on the Admin:Emails list, so it is an admin because of the list. Take it off the list to remove the role.";
    public const string CannotDeleteSelf = "You can't delete your own account here. Use Settings → Delete account.";
    public const string DemoRole = "The role of a demo account can't be changed, and nobody can be made one.";
    public const string CannotDeleteAdmin = "Take the admin role away first, then delete the account.";
}
