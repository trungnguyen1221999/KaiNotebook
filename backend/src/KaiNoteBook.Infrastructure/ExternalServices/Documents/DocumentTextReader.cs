using System.IO.Compression;
using System.Text;
using System.Xml;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace KaiNoteBook.Infrastructure.ExternalServices.Documents;

/// <summary>Reads PDFs with PdfPig and Word (.docx) files by reading the XML inside the zip. Neither needs Office or any outside service.</summary>
public sealed class DocumentTextReader : IDocumentTextReader
{
    private const string WordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    /// <summary>A .docx's text part larger than this once unzipped is refused, so a tiny zip can't expand into a huge one.</summary>
    private const long MaxDocxXmlBytes = 50 * 1024 * 1024;

    public Task<IReadOnlyList<string>> ReadPdfAsync(byte[] bytes, CancellationToken cancellationToken = default) =>
        Task.Run<IReadOnlyList<string>>(() =>
        {
            using var pdf = PdfDocument.Open(bytes);
            if (pdf.NumberOfPages > DocumentErrors.MaxPages) throw new InvalidDataException("Too many pages.");

            var pages = new List<string>(pdf.NumberOfPages);
            foreach (var page in pdf.GetPages())
            {
                cancellationToken.ThrowIfCancellationRequested();
                pages.Add(ContentOrderTextExtractor.GetText(page));
            }

            return pages;
        }, cancellationToken);

    public Task<string> ReadDocxAsync(byte[] bytes, CancellationToken cancellationToken = default) =>
        Task.Run(() =>
        {
            using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
            var entry = zip.GetEntry("word/document.xml") ?? throw new InvalidDataException("Not a Word document.");
            if (entry.Length > MaxDocxXmlBytes) throw new InvalidDataException("The document is too large.");

            using var stream = entry.Open();
            using var xml = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null });

            var text = new StringBuilder();
            while (!xml.EOF)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (xml.NodeType == XmlNodeType.Element && xml.NamespaceURI == WordNamespace)
                {
                    switch (xml.LocalName)
                    {
                        case "t":
                            text.Append(xml.ReadElementContentAsString());
                            continue;
                        case "tab":
                            text.Append('\t');
                            break;
                        case "br" or "cr":
                            text.Append('\n');
                            break;
                    }
                }
                else if (xml.NodeType == XmlNodeType.EndElement && xml.NamespaceURI == WordNamespace && xml.LocalName == "p")
                {
                    text.Append('\n');
                }

                xml.Read();
            }

            return text.ToString();
        }, cancellationToken);
}
