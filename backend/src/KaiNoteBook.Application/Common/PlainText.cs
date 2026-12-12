using System.Text.RegularExpressions;

namespace KaiNoteBook.Application.Common;

/// <summary>Turns a model's Markdown-flavoured reply into plain text.</summary>
public static partial class PlainText
{
    /// <summary>Drops inline Markdown (links, bold, italic, strike, code, escapes) and keeps the words.</summary>
    public static string StripInline(string text)
    {
        text = Image().Replace(text, "$1");
        text = Link().Replace(text, "$1");
        text = Bold().Replace(text, "$2");
        text = Italic().Replace(text, "$2");
        text = Strike().Replace(text, "$1");
        text = Code().Replace(text, "$1");
        return Escape().Replace(text, "$1");
    }

    [GeneratedRegex(@"!\[([^\]]*)\]\([^)]*\)")]
    private static partial Regex Image();

    [GeneratedRegex(@"\[([^\]]+)\]\(([^)]+)\)")]
    private static partial Regex Link();

    [GeneratedRegex(@"(\*\*|__)(.+?)\1")]
    private static partial Regex Bold();

    [GeneratedRegex(@"(?<![\w*])([*_])(?!\s)(.+?)(?<!\s)\1(?![\w*])")]
    private static partial Regex Italic();

    [GeneratedRegex(@"~~(.+?)~~")]
    private static partial Regex Strike();

    [GeneratedRegex(@"`([^`]+)`")]
    private static partial Regex Code();

    [GeneratedRegex(@"\\([\\`*_{}\[\]()#+\-.!|])")]
    private static partial Regex Escape();
}
