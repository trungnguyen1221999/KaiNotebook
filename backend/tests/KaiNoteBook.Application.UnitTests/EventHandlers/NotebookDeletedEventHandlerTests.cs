using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.EventHandlers.Notebooks;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.EventHandlers;

public class NotebookDeletedEventHandlerTests
{
    private static NotebookDeletedEvent DeletedEvent(string? coverKey)
    {
        var notebook = Notebook.Create(Guid.NewGuid(), "Plans", Template.Blank);
        if (coverKey is not null) notebook.ChangeCover(Cover.Create(coverKey));
        notebook.Delete();
        return notebook.DomainEvents.OfType<NotebookDeletedEvent>().Single();
    }

    private static NotebookDeletedEventHandler HandlerFor(FakeFileStorage storage) =>
        new(storage, NullLogger<NotebookDeletedEventHandler>.Instance);

    [Fact]
    public void Deleting_a_notebook_raises_the_event_with_its_cover_key()
    {
        var domainEvent = DeletedEvent("covers/u/c.png");

        Assert.Equal("covers/u/c.png", domainEvent.CoverImageKey);
    }

    [Fact]
    public async Task Removes_everything_uploaded_into_the_notebook_and_its_cover()
    {
        var storage = new FakeFileStorage();
        var domainEvent = DeletedEvent("covers/u/c.png");

        await HandlerFor(storage).Handle(new DomainEventNotification<NotebookDeletedEvent>(domainEvent), CancellationToken.None);

        Assert.Equal([$"notebooks/{domainEvent.OwnerId}/{domainEvent.NotebookId}/"], storage.DeletedPrefixes);
        Assert.Equal(["covers/u/c.png"], storage.DeletedKeys);
    }

    [Fact]
    public async Task Does_not_delete_a_cover_when_there_is_none()
    {
        var storage = new FakeFileStorage();

        await HandlerFor(storage).Handle(new DomainEventNotification<NotebookDeletedEvent>(DeletedEvent(null)), CancellationToken.None);

        Assert.Empty(storage.DeletedKeys);
        Assert.Single(storage.DeletedPrefixes);
    }

    [Fact]
    public async Task Does_not_throw_when_storage_fails()
    {
        await HandlerFor(new FakeFileStorage { FailDeletes = true })
            .Handle(new DomainEventNotification<NotebookDeletedEvent>(DeletedEvent("covers/u/c.png")), CancellationToken.None);
    }
}
