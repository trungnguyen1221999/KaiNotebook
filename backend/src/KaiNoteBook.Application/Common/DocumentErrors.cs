namespace KaiNoteBook.Application.Common;

/// <summary>Limits and error messages for reading the text of an attached document (PDF, Word or plain text).</summary>
public static class DocumentErrors
{
    /// <summary>The most a document sent from the browser may weigh. The chat box checks the same number before sending.</summary>
    public const int MaxUploadBytes = 5 * 1024 * 1024;

    /// <summary>Text kept per document; the AI reads small documents whole and searches larger ones.</summary>
    public const int MaxTextChars = 400_000;

    /// <summary>A page count beyond this is refused, so one file can't keep a server thread busy for long.</summary>
    public const int MaxPages = 2_000;

    public const string NoFile = "No file was sent.";
    public const string UploadTooLarge = "Documents must be 5 MB or smaller.";
    public const string StoredTooLarge = "That file is too large to read.";
    public const string NotFound = "That file is no longer available.";
    public const string UnsupportedType = "Attach a PDF, Word (.docx) or text file.";
    public const string NoText = "No readable text found. Scanned PDFs without a text layer aren't supported yet.";
    public const string Unreadable = "Couldn't read that document. It may be encrypted or damaged.";
    public const string StorageUnavailable = "Couldn't load that file. Please try again.";
}
