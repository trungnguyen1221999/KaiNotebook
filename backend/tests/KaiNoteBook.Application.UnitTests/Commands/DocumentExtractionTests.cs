using System.Text;
using KaiNoteBook.Application.Commands.Documents;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Documents;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class DocumentExtractionTests
{
    private static readonly KaiNoteBook.Domain.Users.Entities.User Owner = TestEntitlements.GoogleUser();

    private sealed class FakeDocumentReader : IDocumentTextReader
    {
        public IReadOnlyList<string> PdfPages { get; init; } = ["page one"];
        public string Docx { get; init; } = "a paragraph";
        public bool Fails { get; init; }

        public Task<IReadOnlyList<string>> ReadPdfAsync(byte[] bytes, CancellationToken cancellationToken = default) =>
            Fails ? throw new InvalidDataException("broken") : Task.FromResult(PdfPages);

        public Task<string> ReadDocxAsync(byte[] bytes, CancellationToken cancellationToken = default) =>
            Fails ? throw new InvalidDataException("broken") : Task.FromResult(Docx);
    }

    private static DocumentExtractor Extractor(FakeDocumentReader? reader = null) => new(reader ?? new FakeDocumentReader());

    private static byte[] Text(string value) => Encoding.UTF8.GetBytes(value);

    [Fact]
    public async Task A_text_file_is_read_as_it_is_and_a_pdf_gets_page_markers()
    {
        var plain = await Extractor().ExtractAsync("notes.md", "", Text("\uFEFF# Hello\n"), CancellationToken.None);
        var pdf = await Extractor(new FakeDocumentReader { PdfPages = ["first", "second"] }).ExtractAsync("a.pdf", "application/pdf", [1], CancellationToken.None);

        Assert.Equal("# Hello", plain.Value.Text);
        Assert.Equal(1, plain.Value.Pages);
        Assert.Equal("--- Page 1 ---\nfirst\n\n--- Page 2 ---\nsecond", pdf.Value.Text);
        Assert.Equal(2, pdf.Value.Pages);
        Assert.False(pdf.Value.Truncated);
    }

    [Fact]
    public async Task The_kind_comes_from_the_type_or_the_name()
    {
        var byName = await Extractor().ExtractAsync("Report.DOCX", "", [1], CancellationToken.None);
        var byType = await Extractor().ExtractAsync("download", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", [1], CancellationToken.None);
        var other = await Extractor().ExtractAsync("photo.png", "image/png", [1], CancellationToken.None);

        Assert.Equal("a paragraph", byName.Value.Text);
        Assert.Equal("a paragraph", byType.Value.Text);
        Assert.Equal(DocumentErrors.UnsupportedType, other.Error);
    }

    [Fact]
    public async Task A_file_with_no_text_or_that_cannot_be_read_is_refused()
    {
        var scanned = await Extractor(new FakeDocumentReader { PdfPages = ["  ", ""] }).ExtractAsync("scan.pdf", "application/pdf", [1], CancellationToken.None);
        var broken = await Extractor(new FakeDocumentReader { Fails = true }).ExtractAsync("a.pdf", "application/pdf", [1], CancellationToken.None);
        var tooManyPages = await Extractor(new FakeDocumentReader { PdfPages = [.. Enumerable.Repeat("x", DocumentErrors.MaxPages + 1)] })
            .ExtractAsync("big.pdf", "application/pdf", [1], CancellationToken.None);

        Assert.Equal(DocumentErrors.NoText, scanned.Error);
        Assert.Equal(DocumentErrors.Unreadable, broken.Error);
        Assert.Equal(DocumentErrors.Unreadable, tooManyPages.Error);
    }

    [Fact]
    public async Task Long_text_is_cut_and_marked_truncated()
    {
        var result = await Extractor().ExtractAsync("long.txt", "text/plain", Text(new string('a', DocumentErrors.MaxTextChars + 10)), CancellationToken.None);

        Assert.True(result.Value.Truncated);
        Assert.Equal(DocumentErrors.MaxTextChars, result.Value.Text.Length);
    }

    [Fact]
    public async Task An_upload_must_have_bytes_and_stay_within_the_size_limit()
    {
        var handler = new ExtractDocumentCommandHandler(Extractor());

        var empty = await handler.Handle(new("a.txt", "text/plain", []), CancellationToken.None);
        var tooBig = await handler.Handle(new("a.txt", "text/plain", new byte[DocumentErrors.MaxUploadBytes + 1]), CancellationToken.None);
        var fine = await handler.Handle(new("a.txt", "text/plain", Text("hi")), CancellationToken.None);

        Assert.Equal(DocumentErrors.NoFile, empty.Error);
        Assert.Equal(DocumentErrors.UploadTooLarge, tooBig.Error);
        Assert.Equal("hi", fine.Value.Text);
    }

    private static (ExtractStoredDocumentCommandHandler Handler, Notebook Notebook, FakeFileStorage Storage, string Key) StoredSetup()
    {
        var notebook = Notebook.Create(Owner.Id, "Plans", Template.Blank);
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);
        var storage = new FakeFileStorage();
        var key = StorageKeys.NewAssetKey(Owner.Id, notebook.Id, "a.txt");
        storage.Files[key] = new StoredFileInfo(5, "text/plain");
        storage.Contents[key] = Text("hello");
        return (new ExtractStoredDocumentCommandHandler(new FakeRepository<Notebook>(notebook), storage, Extractor()), notebook, storage, key);
    }

    [Fact]
    public async Task A_person_who_can_open_the_notebook_can_have_its_file_read_and_a_stranger_cannot()
    {
        var (handler, _, _, key) = StoredSetup();

        var viewer = await handler.Handle(new(Guid.NewGuid(), "viewer@example.com", key, "a.txt"), CancellationToken.None);
        var stranger = await handler.Handle(new(Guid.NewGuid(), "stranger@example.com", key, "a.txt"), CancellationToken.None);

        Assert.Equal("hello", viewer.Value.Text);
        Assert.Equal(DocumentErrors.NotFound, stranger.Error);
    }

    [Fact]
    public async Task A_forged_key_a_missing_file_and_a_huge_file_are_refused()
    {
        var (handler, notebook, storage, key) = StoredSetup();
        var forged = StorageKeys.NewAssetKey(Guid.NewGuid(), notebook.Id, "a.txt");
        var missing = StorageKeys.NewAssetKey(Owner.Id, notebook.Id, "gone.txt");
        var huge = StorageKeys.NewAssetKey(Owner.Id, notebook.Id, "huge.txt");
        storage.Files[huge] = new StoredFileInfo(StorageKeys.FileMaxBytes + 1, "text/plain");

        Assert.Equal(DocumentErrors.NotFound, (await handler.Handle(new(Owner.Id, null, forged, "a.txt"), CancellationToken.None)).Error);
        Assert.Equal(DocumentErrors.NotFound, (await handler.Handle(new(Owner.Id, null, "covers/x.png", "x.png"), CancellationToken.None)).Error);
        Assert.Equal(DocumentErrors.NotFound, (await handler.Handle(new(Owner.Id, null, missing, "gone.txt"), CancellationToken.None)).Error);
        Assert.Equal(DocumentErrors.StoredTooLarge, (await handler.Handle(new(Owner.Id, null, huge, "huge.txt"), CancellationToken.None)).Error);
        Assert.Equal("hello", (await handler.Handle(new(Owner.Id, null, key, "a.txt"), CancellationToken.None)).Value.Text);
    }
}
