using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Notebooks;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class FileUploadTests
{
    private static readonly KaiNoteBook.Domain.Users.Entities.User Owner = TestEntitlements.GoogleUser();
    private static readonly Guid OwnerId = Owner.Id;

    private static Notebook NewNotebook(LinkAccess access = LinkAccess.Restricted)
    {
        var notebook = Notebook.Create(OwnerId, "Plans", Template.Blank);
        if (access != LinkAccess.Restricted) notebook.SetLinkAccess(access);
        return notebook;
    }

    private static RequestAssetUploadCommandHandler AssetHandler(Notebook notebook, FakeFileStorage? storage = null) =>
        new(new FakeRepository<Notebook>(notebook), storage ?? new FakeFileStorage());

    private static RequestAssetUploadCommand AssetRequest(Notebook notebook, Guid userId, string? email = null, AssetKind kind = AssetKind.Image,
        string name = "photo.PNG", string type = "image/png", long size = 1000) =>
        new(notebook.Id, userId, email, kind, name, type, size);

    [Fact]
    public async Task Owner_gets_an_upload_key_under_their_notebook()
    {
        var notebook = NewNotebook();

        var result = await AssetHandler(notebook).Handle(AssetRequest(notebook, OwnerId), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.StartsWith($"notebooks/{OwnerId}/{notebook.Id}/", result.Value.Key);
        Assert.EndsWith(".png", result.Value.Key);
        Assert.Equal("image/png", result.Value.ContentType);
    }

    [Fact]
    public async Task An_editor_uploads_under_the_owners_prefix()
    {
        var notebook = NewNotebook();
        notebook.InviteByEmail("editor@example.com", ShareRole.Edit);

        var result = await AssetHandler(notebook).Handle(AssetRequest(notebook, Guid.NewGuid(), "editor@example.com"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.StartsWith($"notebooks/{OwnerId}/{notebook.Id}/", result.Value.Key);
    }

    [Fact]
    public async Task A_viewer_cannot_upload()
    {
        var notebook = NewNotebook();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);

        var result = await AssetHandler(notebook).Handle(AssetRequest(notebook, Guid.NewGuid(), "viewer@example.com"), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.NoEditAccess, result.Error);
    }

    [Fact]
    public async Task A_stranger_cannot_upload_to_a_restricted_notebook()
    {
        var notebook = NewNotebook();

        var result = await AssetHandler(notebook).Handle(AssetRequest(notebook, Guid.NewGuid(), "stranger@example.com"), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.NotFound, result.Error);
    }

    [Theory]
    [InlineData(AssetKind.Image, "application/pdf", 1000, NotebookApplicationErrors.ImageTypeNotAllowed)]
    [InlineData(AssetKind.Image, "image/png", 10 * 1024 * 1024 + 1, NotebookApplicationErrors.ImageTooLarge)]
    [InlineData(AssetKind.File, "application/pdf", 25 * 1024 * 1024 + 1, NotebookApplicationErrors.FileTooLarge)]
    public async Task Rejects_uploads_that_break_the_limits(AssetKind kind, string type, long size, string expected)
    {
        var notebook = NewNotebook();

        var result = await AssetHandler(notebook).Handle(AssetRequest(notebook, OwnerId, kind: kind, type: type, size: size), CancellationToken.None);

        Assert.Equal(expected, result.Error);
    }

    [Fact]
    public async Task Cover_upload_key_is_issued_to_the_user_and_checked_by_type_and_size()
    {
        var handler = new RequestCoverUploadCommandHandler(new FakeFileStorage());

        var ok = await handler.Handle(new RequestCoverUploadCommand(OwnerId, "image/webp", 1000), CancellationToken.None);
        var badType = await handler.Handle(new RequestCoverUploadCommand(OwnerId, "image/gif", 1000), CancellationToken.None);
        var tooBig = await handler.Handle(new RequestCoverUploadCommand(OwnerId, "image/png", StorageKeys.CoverMaxBytes + 1), CancellationToken.None);

        Assert.True(StorageKeys.IsCoverKeyOf(OwnerId, ok.Value.Key));
        Assert.Equal(NotebookApplicationErrors.CoverTypeNotAllowed, badType.Error);
        Assert.Equal(NotebookApplicationErrors.CoverTooLarge, tooBig.Error);
    }

    private static CreateNotebookCommandHandler CreateHandler(FakeFileStorage storage) =>
        new(new FakeRepository<Notebook>(), new FakeRepository<Page>(), new NoopUnitOfWork(), storage, new FakeRepository<CustomTemplate>(), TestEntitlements.For(Owner));

    private sealed class NoopUnitOfWork : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) => Task.FromResult(0);
    }

    [Fact]
    public async Task Creating_a_notebook_rejects_a_cover_key_issued_to_someone_else()
    {
        var storage = new FakeFileStorage();
        var foreignKey = StorageKeys.NewCoverKey(Guid.NewGuid(), "image/png");
        storage.Files[foreignKey] = new StoredFileInfo(100, "image/png");

        var result = await CreateHandler(storage).Handle(new CreateNotebookCommand(OwnerId, "Plans", Template.Blank, null, foreignKey), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.CoverKeyInvalid, result.Error);
    }

    [Fact]
    public async Task Creating_a_notebook_requires_the_cover_upload_to_have_landed()
    {
        var key = StorageKeys.NewCoverKey(OwnerId, "image/png");

        var result = await CreateHandler(new FakeFileStorage()).Handle(new CreateNotebookCommand(OwnerId, "Plans", Template.Blank, null, key), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.CoverNotUploaded, result.Error);
    }

    [Fact]
    public async Task Creating_a_notebook_deletes_and_rejects_an_oversized_cover()
    {
        var storage = new FakeFileStorage();
        var key = StorageKeys.NewCoverKey(OwnerId, "image/png");
        storage.Files[key] = new StoredFileInfo(StorageKeys.CoverMaxBytes + 1, "image/png");

        var result = await CreateHandler(storage).Handle(new CreateNotebookCommand(OwnerId, "Plans", Template.Blank, null, key), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.CoverRejected, result.Error);
        Assert.Contains(key, storage.DeletedKeys);
    }

    [Fact]
    public async Task Creating_a_notebook_with_a_valid_cover_returns_its_signed_url()
    {
        var storage = new FakeFileStorage();
        var key = StorageKeys.NewCoverKey(OwnerId, "image/png");
        storage.Files[key] = new StoredFileInfo(100, "image/png");

        var result = await CreateHandler(storage).Handle(new CreateNotebookCommand(OwnerId, "Plans", Template.Blank, null, key), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal($"https://storage.test/download/{key}", result.Value.CoverImageUrl);
    }

    private static GetAssetQueryHandler AssetQueryHandler(Notebook notebook, FakeFileStorage storage) =>
        new(new FakeRepository<Notebook>(notebook), storage);

    [Fact]
    public async Task A_shared_viewer_can_read_a_notebook_file_but_a_stranger_cannot()
    {
        var notebook = NewNotebook();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);
        var storage = new FakeFileStorage();
        var key = StorageKeys.NewAssetKey(OwnerId, notebook.Id, "a.pdf");
        storage.Files[key] = new StoredFileInfo(500, "application/pdf");
        var handler = AssetQueryHandler(notebook, storage);

        var viewer = await handler.Handle(new GetAssetQuery(Guid.NewGuid(), "viewer@example.com", key, IncludeInfo: true), CancellationToken.None);
        var stranger = await handler.Handle(new GetAssetQuery(Guid.NewGuid(), "stranger@example.com", key), CancellationToken.None);

        Assert.NotNull(viewer);
        Assert.Equal(500, viewer.Size);
        Assert.Equal("application/pdf", viewer.ContentType);
        Assert.Null(stranger);
    }

    [Fact]
    public async Task A_key_that_names_the_wrong_owner_is_not_readable()
    {
        var notebook = NewNotebook(LinkAccess.View);
        var forgedKey = StorageKeys.NewAssetKey(Guid.NewGuid(), notebook.Id, "a.pdf");

        var result = await AssetQueryHandler(notebook, new FakeFileStorage()).Handle(new GetAssetQuery(Guid.NewGuid(), null, forgedKey), CancellationToken.None);

        Assert.Null(result);
    }
}
