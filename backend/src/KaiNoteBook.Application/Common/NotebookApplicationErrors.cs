namespace KaiNoteBook.Application.Common;

/// <summary>
/// Error messages for Notebooks use cases that aren't Domain invariants (a
/// missing entity, a permission check) — Domain's own validation messages
/// live in <c>NotebookErrors</c> instead.
/// </summary>
public static class NotebookApplicationErrors
{
    public const string NotFound = "Notebook not found.";
    public const string OwnerOnly = "Only the notebook's owner can do this.";
    public const string NoEditAccess = "You don't have permission to edit this notebook.";
    public const string PageNotFound = "Page not found.";
    public const string TooManyInvitees = "Invite up to 20 people at a time.";
    public const string InviteMessageTooLong = "Keep the message under 500 characters.";

    public const string CoverTypeNotAllowed = "Use a JPG, PNG, WebP or AVIF image.";
    public const string CoverTooLarge = "Cover images must be 5 MB or smaller.";
    public const string CoverKeyInvalid = "That cover image is not valid. Please upload it again.";
    public const string CoverNotUploaded = "The cover image did not finish uploading. Please try again.";
    public const string CoverRejected = "Cover images must be a JPG, PNG, WebP or AVIF of 5 MB or less.";
    public const string ImageTypeNotAllowed = "Use a PNG, JPG, GIF, WebP or AVIF image.";
    public const string ImageTooLarge = "Images must be 10 MB or smaller.";
    public const string FileTooLarge = "Files must be 25 MB or smaller.";
}
