using KaiNoteBook.Application.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Common;

public class NotebookAccessTests
{
    private static Notebook NewNotebook(Guid ownerId, LinkAccess linkAccess = LinkAccess.Restricted)
    {
        var notebook = Notebook.Create(ownerId, "Test notebook", Template.Blank);
        if (linkAccess != LinkAccess.Restricted) notebook.SetLinkAccess(linkAccess);
        return notebook;
    }

    [Fact]
    public void Resolve_returns_Owner_for_the_notebooks_owner()
    {
        var ownerId = Guid.NewGuid();
        var notebook = NewNotebook(ownerId);

        var role = NotebookAccess.Resolve(notebook, ownerId, userEmail: null);

        Assert.Equal(NotebookRole.Owner, role);
    }

    [Fact]
    public void Resolve_returns_null_for_a_stranger_when_the_notebook_is_restricted()
    {
        var notebook = NewNotebook(Guid.NewGuid());

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), "stranger@example.com");

        Assert.Null(role);
    }

    [Theory]
    [InlineData(ShareRole.View, NotebookRole.View)]
    [InlineData(ShareRole.Edit, NotebookRole.Edit)]
    public void Resolve_returns_the_invited_persons_share_role(ShareRole shareRole, NotebookRole expected)
    {
        var notebook = NewNotebook(Guid.NewGuid());
        notebook.InviteByEmail("person@example.com", shareRole);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), "person@example.com");

        Assert.Equal(expected, role);
    }

    [Fact]
    public void Resolve_matches_an_invited_email_regardless_of_case_or_surrounding_whitespace()
    {
        var notebook = NewNotebook(Guid.NewGuid());
        notebook.InviteByEmail("Person@Example.com", ShareRole.Edit);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), "  person@example.com  ");

        Assert.Equal(NotebookRole.Edit, role);
    }

    [Theory]
    [InlineData(LinkAccess.View, NotebookRole.View)]
    [InlineData(LinkAccess.Edit, NotebookRole.Edit)]
    public void Resolve_returns_the_links_access_for_an_uninvited_visitor(LinkAccess linkAccess, NotebookRole expected)
    {
        var notebook = NewNotebook(Guid.NewGuid(), linkAccess);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), userEmail: null);

        Assert.Equal(expected, role);
    }

    [Fact]
    public void Resolve_prefers_the_links_Edit_access_over_a_weaker_View_invite()
    {
        var notebook = NewNotebook(Guid.NewGuid(), LinkAccess.Edit);
        notebook.InviteByEmail("person@example.com", ShareRole.View);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), "person@example.com");

        Assert.Equal(NotebookRole.Edit, role);
    }

    [Fact]
    public void Resolve_keeps_an_Edit_invite_even_when_the_links_access_is_only_View()
    {
        var notebook = NewNotebook(Guid.NewGuid(), LinkAccess.View);
        notebook.InviteByEmail("person@example.com", ShareRole.Edit);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), "person@example.com");

        Assert.Equal(NotebookRole.Edit, role);
    }

    [Fact]
    public void Resolve_ignores_shares_for_a_guest_with_no_email_but_still_honors_link_access()
    {
        var notebook = NewNotebook(Guid.NewGuid(), LinkAccess.View);

        var role = NotebookAccess.Resolve(notebook, Guid.NewGuid(), userEmail: null);

        Assert.Equal(NotebookRole.View, role);
    }

    [Fact]
    public void CanEdit_is_true_for_Owner_and_Edit_but_not_View()
    {
        Assert.True(NotebookAccess.CanEdit(NotebookRole.Owner));
        Assert.True(NotebookAccess.CanEdit(NotebookRole.Edit));
        Assert.False(NotebookAccess.CanEdit(NotebookRole.View));
    }
}
