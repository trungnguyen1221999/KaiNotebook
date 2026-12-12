using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace KaiNoteBook.Application.Ai;

/// <summary>
/// Whether a request explicitly asks for something drawn (a diagram, sketch, mind map...) rather than text, and what kind
/// of drawing. The AI only draws when asked; everything else is answered in text. English and Vietnamese; the request is
/// matched with accents removed, so "vẽ sơ đồ" and "ve so do" are the same.
/// </summary>
public static partial class DrawingIntent
{
    // "delete the diagram" is not a request to draw one.
    [GeneratedRegex(@"\b(delete|remove|erase|clear|undo|discard|xoa|bo|huy)\b", RegexOptions.IgnoreCase)]
    private static partial Regex NotDrawing();

    // "ve" alone is Vietnamese for "draw", but must not match the "ve" in "I've".
    [GeneratedRegex(@"(?<![\w'’])ve\b|\b(diagrams?|flow ?charts?|mind ?maps?|concept ?maps?|sketch(?:note)?(?:es|s)?|draw|drawings?|visuali[sz]e|visually|illustrat\w*|infographics?|picture of|so do|luu do|ban do tu duy|hinh ve|hinh minh hoa|truc quan hoa)\b", RegexOptions.IgnoreCase)]
    private static partial Regex DrawRequest();

    /// <summary>A whole illustrated page of notes rather than one diagram.</summary>
    [GeneratedRegex(@"\b(sketch ?notes?|visual notes?|doodle notes?|illustrated|infographics?|(?:hand[- ]?drawn|visual|drawn) (?:study )?(?:notes?|summary|summaries|page|sheet|explanation)|notes? (?:with|and) (?:drawings?|diagrams?|illustrations?|pictures?|doodles?)|ghi chu (?:truc quan|bang hinh|minh hoa|ve tay))\b", RegexOptions.IgnoreCase)]
    private static partial Regex SketchRequest();

    /// <summary>The subject is a physical thing to picture (its parts, anatomy, structure), not a process or a set of ideas.</summary>
    [GeneratedRegex(@"\b(anatomy|anatomical|parts?|organs?|cross[- ]?sections?|labell?ed|label (?:the|its)|structure of|external features|internal features|inside (?:of )?(?:a|an|the)|what (?:does|do) .+ look like|picture of|drawing of|illustration of|bo phan|cau tao|giai phau|cac phan)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PhysicalSubject();

    [GeneratedRegex(@"\b(architecture|system design|workflow|work flow|process|pipeline|roadmap|algorithm|software|api|code|database|plan|strategy|of speech|sentence|essay|story|argument|quy trinh|thuat toan|ke hoach|chien luoc)\b", RegexOptions.IgnoreCase)]
    private static partial Regex AbstractSubject();

    [GeneratedRegex(@"(?<![\w'’])ve\b|\b(diagram|draw|drawing|sketch|picture|illustrat\w*|label\w*|show|visuali[sz]e|so do|hinh)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PictureWords();

    /// <summary>The request without accents ("sơ đồ" → "so do"), so it is matched the same however it was typed.</summary>
    public static string Plain(string request)
    {
        var decomposed = request.Normalize(NormalizationForm.FormD);
        var plain = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            plain.Append(c switch { 'đ' => 'd', 'Đ' => 'D', _ => c });
        }
        return plain.ToString();
    }

    public static bool WantsDiagram(string request)
    {
        request = Plain(request);
        return DrawRequest().IsMatch(request) && !NotDrawing().IsMatch(request);
    }

    /// <summary>Asks for a whole illustrated page of notes rather than one diagram.</summary>
    public static bool WantsSketchnote(string request)
    {
        request = Plain(request);
        return SketchRequest().IsMatch(request) && !NotDrawing().IsMatch(request);
    }

    /// <summary>The subject is a physical thing, so a labeled picture of it fits better than boxes and arrows.</summary>
    public static bool WantsIllustration(string request)
    {
        var plain = Plain(request);
        return WantsDiagram(request) && PictureWords().IsMatch(plain) && PhysicalSubject().IsMatch(plain) && !AbstractSubject().IsMatch(plain);
    }

    /// <summary>The user explicitly asked for something drawn. Without this the AI writes text only.</summary>
    public static bool Wants(string request) => WantsDiagram(request) || WantsSketchnote(request);
}
