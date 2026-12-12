using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Application.Queries.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class GetNotebookInvitePreviewQueryHandlerTests
{
    private sealed class FakeRepository<T> : IRepository<T> where T : Entity
    {
        private readonly List<T> _items;
        public FakeRepository(params T[] items) => _items = [.. items];

        public Task<T?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult(_items.FirstOrDefault(i => i.Id == id));

        public Task<T?> FirstOrDefaultAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
            Task.FromResult(_items.FirstOrDefault(specification.Criteria!.Compile()));

        public Task<IReadOnlyList<T>> ListAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<T>>([.. _items.Where(specification.Criteria!.Compile())]);

        public void Add(T entity) => _items.Add(entity);
        public void Remove(T entity) => _items.Remove(entity);
    }

    [Fact]
    public async Task Returns_the_title_emoji_and_owners_name()
    {
        var owner = User.CreateFromGoogle("g-1", Email.Create("owner@example.com"), "Ada Owner", null);
        var notebook = Notebook.Create(owner.Id, "Trip plan", Template.Blank, "🧳");
        var handler = new GetNotebookInvitePreviewQueryHandler(new FakeRepository<Notebook>(notebook), new FakeRepository<User>(owner));

        var preview = await handler.Handle(new GetNotebookInvitePreviewQuery(notebook.Id), CancellationToken.None);

        Assert.NotNull(preview);
        Assert.Equal("Trip plan", preview.Title);
        Assert.Equal("🧳", preview.Emoji);
        Assert.Equal("Ada Owner", preview.OwnerName);
    }

    [Fact]
    public async Task Returns_null_when_the_notebook_does_not_exist()
    {
        var handler = new GetNotebookInvitePreviewQueryHandler(new FakeRepository<Notebook>(), new FakeRepository<User>());

        Assert.Null(await handler.Handle(new GetNotebookInvitePreviewQuery(Guid.NewGuid()), CancellationToken.None));
    }
}
