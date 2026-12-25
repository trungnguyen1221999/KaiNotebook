using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Notebooks.Entities;

/// <summary>
/// A user's notebook — the "book" that holds pages. Ported from the
/// `notebooks` table. Pages are their own aggregate (see <see cref="Page"/>):
/// a notebook doesn't hold them in memory, only `NotebookId` on <see cref="Page"/>
/// links back, so loading a notebook never means loading every page and element in it.
/// </summary>
public sealed class Notebook : AuditableEntity
{
    private readonly List<NotebookShare> _shares = [];

    public Guid OwnerId { get; private set; }
    public string Title { get; private set; }
    public string Emoji { get; private set; }
    public Cover Cover { get; private set; }

    /// <summary>Default template applied to new pages added to this notebook. <see cref="Template.Blank"/> when an admin-made one is the default (see <see cref="DefaultCustomTemplateId"/>).</summary>
    public Template DefaultTemplate { get; private set; }

    /// <summary>The admin-made template that is the default for new pages, if the notebook uses one instead of a built-in one.</summary>
    public Guid? DefaultCustomTemplateId { get; private set; }

    /// <summary>The default for new pages as a choice, built-in or admin-made.</summary>
    public TemplateChoice DefaultChoice => TemplateChoice.Of(DefaultTemplate, DefaultCustomTemplateId);

    public LinkAccess LinkAccess { get; private set; }

    public IReadOnlyCollection<NotebookShare> Shares => _shares.AsReadOnly();

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private Notebook() { }
#pragma warning restore CS8618

    public static Notebook Create(Guid ownerId, string title, TemplateChoice defaultTemplate, string emoji = "📓")
    {
        if (string.IsNullOrWhiteSpace(title)) throw new DomainException(NotebookErrors.TitleRequired);

        var now = DateTimeOffset.UtcNow;
        var notebook = new Notebook
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            Title = title.Trim(),
            Emoji = emoji.Trim(),
            Cover = Cover.Default,
            DefaultTemplate = defaultTemplate.Template,
            DefaultCustomTemplateId = defaultTemplate.CustomTemplateId,
            LinkAccess = LinkAccess.Restricted,
            CreatedAt = now,
            UpdatedAt = now,
        };
        notebook.AddDomainEvent(new NotebookCreatedEvent(
            notebook.Id,
            notebook.OwnerId,
            notebook.Title,
            notebook.Emoji,
            notebook.Cover,
            notebook.DefaultTemplate,
            notebook.LinkAccess));
        return notebook;
    }

    /// <summary>
    /// A notebook the app itself provides (a sample): it keeps the same id in every database, anyone signed in can open it but nobody
    /// can change it, and creating it raises no event, so it never shows in the live feed.
    /// </summary>
    public static Notebook CreateSample(Guid id, string title, string emoji, Cover cover)
    {
        var notebook = Create(SampleNotebooks.OwnerId, title, TemplateChoice.BuiltIn(Template.Blank), emoji);
        notebook.ClearDomainEvents();
        notebook.Id = id;
        notebook.Cover = cover;
        notebook.LinkAccess = LinkAccess.View;
        return notebook;
    }

    public void Rename(string title)
    {
        if (string.IsNullOrWhiteSpace(title)) throw new DomainException(NotebookErrors.TitleRequired);
        Title = title.Trim();
        Touch();
    }

    public void ChangeCover(Cover cover)
    {
        Cover = cover;
        Touch();
    }

    public void ChangeDefaultTemplate(TemplateChoice template)
    {
        DefaultTemplate = template.Template;
        DefaultCustomTemplateId = template.CustomTemplateId;
        Touch();
    }

    /// <summary>
    /// Marks the notebook as changed because one of its pages did (saving
    /// content never touches the Notebook aggregate itself otherwise — see
    /// Page.cs), so "most recently updated" still reflects content edits.
    /// </summary>
    public void NotifyContentChanged() => Touch();

    public void SetLinkAccess(LinkAccess access)
    {
        LinkAccess = access;
        Touch();
    }

    /// <summary>
    /// The only way to create a Page from outside the Domain project — Page.Create is
    /// internal. The Application layer decides <paramref name="position"/> (it queries
    /// IPageRepository for the notebook's existing pages; Notebook doesn't hold them).
    /// <paramref name="id"/> lets the caller use an id already known on the client.
    /// </summary>
    public Page AddPage(int position, TemplateChoice? template = null, Guid? id = null) =>
        Page.Create(Id, position, template ?? DefaultChoice, id);

    /// <summary>
    /// Invites someone by email. Throws if that email is already invited —
    /// mirrors the `notebook_shares_notebook_email_uq` unique constraint.
    /// The only way to create a NotebookShare — NotebookShare.Create is internal.
    /// </summary>
    public NotebookShare InviteByEmail(string email, ShareRole role, Guid? invitedBy = null, bool notifyInvitee = true, string? message = null)
    {
        var validatedEmail = Email.Create(email);
        var share = NotebookShare.Create(Id, validatedEmail, role, invitedBy);
        if (_shares.Any(s => s.Email == share.Email))
            throw new DomainException(NotebookErrors.EmailAlreadyInvited(share.Email.Value));

        _shares.Add(share);
        AddDomainEvent(new NotebookShareCreatedEvent(
            share.Id, Id, Title, Emoji, share.Email, role, invitedBy, notifyInvitee, string.IsNullOrWhiteSpace(message) ? null : message.Trim()));
        Touch();
        return share;
    }

    public void RemoveShare(Guid shareId)
    {
        _shares.RemoveAll(s => s.Id == shareId);
        Touch();
    }

    /// <summary>
    /// Call right before removing the notebook from its repository; raises the event that lets
    /// the system clean up what this notebook left behind (uploaded files).
    /// </summary>
    public void Delete() => AddDomainEvent(new NotebookDeletedEvent(Id, OwnerId, Cover.CustomImageKey));
}
