using System.Text;
using System.Text.RegularExpressions;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Documents;

/// <summary>
/// Turns a PDF, Word or plain-text file into the text the AI is given. It decides what kind of file it is (by
/// type or by name), reads it through <see cref="IDocumentTextReader"/> and shapes the result: pages marked,
/// blank files refused, long text cut at <see cref="DocumentErrors.MaxTextChars"/>.
/// </summary>
public sealed partial class DocumentExtractor
{
    private const string PdfType = "application/pdf";
    private const string DocxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    private readonly IDocumentTextReader _reader;

    public DocumentExtractor(IDocumentTextReader reader)
    {
        _reader = reader;
    }

    public async Task<Result<DocumentDto>> ExtractAsync(string name, string contentType, byte[] bytes, CancellationToken cancellationToken)
    {
        name = name.Length > 255 ? name[..255] : name;
        var type = contentType.Trim().ToLowerInvariant();

        IReadOnlyList<string> pages;
        try
        {
            if (type == PdfType || name.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                pages = await _reader.ReadPdfAsync(bytes, cancellationToken);
                if (pages.Count > DocumentErrors.MaxPages) return Result.Failure<DocumentDto>(DocumentErrors.Unreadable);
            }
            else if (type == DocxType || name.EndsWith(".docx", StringComparison.OrdinalIgnoreCase))
            {
                pages = [await _reader.ReadDocxAsync(bytes, cancellationToken)];
            }
            else if (TextName().IsMatch(name) || type.StartsWith("text/", StringComparison.Ordinal))
            {
                pages = [Encoding.UTF8.GetString(bytes).TrimStart('\uFEFF')];
            }
            else
            {
                return Result.Failure<DocumentDto>(DocumentErrors.UnsupportedType);
            }
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception)
        {
            return Result.Failure<DocumentDto>(DocumentErrors.Unreadable);
        }

        var text = pages.Count > 1
            ? string.Join("\n\n", pages.Select((p, i) => $"--- Page {i + 1} ---\n{p.Trim()}"))
            : (pages.Count == 1 ? pages[0] : "").Trim();
        if (string.IsNullOrWhiteSpace(PageMarker().Replace(text, ""))) return Result.Failure<DocumentDto>(DocumentErrors.NoText);

        var truncated = text.Length > DocumentErrors.MaxTextChars;
        return Result.Success(new DocumentDto(Guid.NewGuid(), name, pages.Count, truncated ? text[..DocumentErrors.MaxTextChars] : text, truncated));
    }

    [GeneratedRegex(@"\.(txt|md|markdown|csv|json)$", RegexOptions.IgnoreCase)]
    private static partial Regex TextName();

    [GeneratedRegex(@"--- Page \d+ ---")]
    private static partial Regex PageMarker();
}
