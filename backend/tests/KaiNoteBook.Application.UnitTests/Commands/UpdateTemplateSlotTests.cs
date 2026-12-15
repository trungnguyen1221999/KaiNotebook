using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.Errors;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class UpdateTemplateSlotTests
{
    private static readonly Guid OwnerId = Guid.NewGuid();

    private static (Notebook Notebook, Page Page, UpdateTemplateSlotCommandHandler Handler, FakeUnitOfWork Uow) Setup()
    {
        var notebook = Notebook.Create(OwnerId, "Plans", Template.Brainstorm);
        var page = notebook.AddPage(0);
        var uow = new FakeUnitOfWork();
        return (notebook, page, new(new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), uow), uow);
    }

    [Fact]
    public async Task Owner_can_rename_and_remove_a_slot_and_gets_the_page_back()
    {
        var (notebook, page, handler, uow) = Setup();

        await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:2", " Marketing ", false), CancellationToken.None);
        var result = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:3", null, true), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(TemplateSlot.Create("Marketing", false), result.Value.Slots["ideas:2"]);
        Assert.Equal(TemplateSlot.Create(null, true), result.Value.Slots["ideas:3"]);
        Assert.Equal(2, uow.Saves);
    }

    [Fact]
    public async Task Restoring_a_slot_to_its_default_forgets_the_edit()
    {
        var (notebook, page, handler, _) = Setup();
        await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:3", null, true), CancellationToken.None);

        var result = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:3", null, false), CancellationToken.None);

        Assert.Empty(result.Value.Slots);
    }

    [Fact]
    public async Task A_viewer_cannot_edit_the_template()
    {
        var (notebook, page, handler, uow) = Setup();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);

        var result = await handler.Handle(new(notebook.Id, page.Id, Guid.NewGuid(), "viewer@example.com", "main", "Hi", false), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.NoEditAccess, result.Error);
        Assert.Equal(0, uow.Saves);
    }

    [Fact]
    public async Task A_page_of_another_notebook_is_not_found()
    {
        var (notebook, _, handler, _) = Setup();

        var result = await handler.Handle(new(notebook.Id, Guid.NewGuid(), OwnerId, null, "main", "Hi", false), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.PageNotFound, result.Error);
    }

    [Fact]
    public async Task Moving_a_slot_is_kept_until_it_is_put_back()
    {
        var (notebook, page, handler, _) = Setup();

        var moved = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:2", null, false, 40, -25), CancellationToken.None);
        var back = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas:2", null, false, 0, 0), CancellationToken.None);

        Assert.Equal(TemplateSlot.Create(null, false, 40, -25), moved.Value.Slots["ideas:2"]);
        Assert.Empty(back.Value.Slots);
    }

    [Fact]
    public async Task A_position_far_off_the_page_is_refused()
    {
        var (notebook, page, handler, _) = Setup();

        var result = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "main", null, false, TemplateSlot.MaxOffset + 1, 0), CancellationToken.None);

        Assert.Equal(NotebookErrors.SlotOffsetInvalid, result.Error);
    }

    [Fact]
    public async Task Bad_keys_and_long_labels_are_refused()
    {
        var (notebook, page, handler, _) = Setup();

        var key = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "ideas 2; drop", "Hi", false), CancellationToken.None);
        var label = await handler.Handle(new(notebook.Id, page.Id, OwnerId, null, "main", new string('x', 81), false), CancellationToken.None);

        Assert.Equal(NotebookErrors.SlotKeyInvalid, key.Error);
        Assert.Equal(NotebookErrors.SlotLabelTooLong, label.Error);
    }

    [Fact]
    public void Changing_the_template_clears_the_edits_of_the_old_one()
    {
        var (_, page, _, _) = Setup();
        page.CustomizeSlot("ideas:2", "Marketing", false);

        page.ChangeTemplate(Template.Brainstorm);
        Assert.Single(page.Slots);

        page.ChangeTemplate(Template.Blank);
        Assert.Empty(page.Slots);
    }
}
