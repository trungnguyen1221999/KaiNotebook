namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Pulls the text out of document files. Implemented in Infrastructure over the PDF and Word file formats; the
/// Application layer decides which kind a file is and what to do with the text.
/// Both methods throw when the file is damaged, encrypted or not really that kind of file.
/// </summary>
public interface IDocumentTextReader
{
    /// <summary>The text of each page of a PDF, in reading order.</summary>
    Task<IReadOnlyList<string>> ReadPdfAsync(byte[] bytes, CancellationToken cancellationToken = default);

    /// <summary>The text of a Word (.docx) document, one paragraph per line.</summary>
    Task<string> ReadDocxAsync(byte[] bytes, CancellationToken cancellationToken = default);
}
