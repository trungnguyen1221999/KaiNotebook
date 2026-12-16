using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Templates;

/// <summary>What a writing area of a template is, which decides how the AI and the voice writer put text into it.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ZoneKind
{
    /// <summary>One writing area; content stacks top to bottom.</summary>
    Flow,

    /// <summary>A single labelled line, such as the title or the date.</summary>
    Field,

    /// <summary>Printed rows; each entry takes the next row, or the row its leading text names (an hour, a weekday).</summary>
    Rows,

    /// <summary>Separate boxes (days, cards) in a grid; each entry gets its own box.</summary>
    Cells,

    /// <summary>One printed box (a code block) that one element covers.</summary>
    Box,

    /// <summary>Separate boxes at places the template names one by one (the bubbles of a mind map); each entry gets its own.</summary>
    Spots,
}

/// <summary>How text sits in a writing area.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ZoneSit
{
    /// <summary>The text's baseline rests on the area's writing lines.</summary>
    Line,

    /// <summary>Each line is centred in a fixed-height row.</summary>
    Row,

    /// <summary>Top-aligned in the box, no lines.</summary>
    Top,

    /// <summary>Centred vertically in the box, no lines.</summary>
    Middle,
}

/// <summary>A marker printed at the start of each row.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ZoneMarker
{
    None,
    Check,
    Number,
}

/// <summary>What the start of an entry's text names when it is put into rows or cells.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ZoneKeys
{
    /// <summary>The next free row or cell.</summary>
    Index,

    /// <summary>An hour ("9 am: Standup"); the first row is <see cref="TemplateZone.FirstKey"/>.</summary>
    Hours,

    /// <summary>A weekday ("Mon", "Tuesday"); the first cell is Monday.</summary>
    Weekdays,

    /// <summary>A day of the month ("14", "Mar 14"); the first cell is day 1.</summary>
    Days,
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ZoneTextSize
{
    Sm,
    Md,
    Lg,
}

/// <summary>One box of a <see cref="ZoneKind.Spots"/> area: the name an entry can give it, where it is, and the named part of the paper it moves with.</summary>
public sealed partial record TemplateSpot
{
    public string Key { get; }
    public double X { get; }
    public double Y { get; }
    public double Width { get; }
    public double Height { get; }

    /// <summary>The key of the paper part (see <see cref="TemplateLayer.Key"/>) this box is on, or null.</summary>
    public string? Follows { get; }

    [JsonConstructor]
    private TemplateSpot(string key, double x, double y, double width, double height, string? follows)
    {
        Key = key;
        X = x;
        Y = y;
        Width = width;
        Height = height;
        Follows = follows;
    }

    public static TemplateSpot Create(string key, double x, double y, double width, double height, string? follows = null)
    {
        key = key?.Trim() ?? "";
        if (!SpotKey().IsMatch(key)) throw new DomainException(TemplateErrors.SpotInvalid);
        if (!TemplateLayer.RegionFits(x, y, width, height) || width < 12 || height < 12) throw new DomainException(TemplateErrors.ZoneTooSmall);
        return new TemplateSpot(key, x, y, width, height, TemplateLayer.NormalizeKey(follows));
    }

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9:-]{0,23}$")]
    private static partial Regex SpotKey();
}

/// <summary>A printed column of a table made of <see cref="ZoneKind.Rows"/>: what a table's column of that name is put into.</summary>
public sealed partial record TemplateColumn
{
    public string Key { get; }
    public double X { get; }
    public double Width { get; }

    [JsonConstructor]
    private TemplateColumn(string key, double x, double width)
    {
        Key = key;
        X = x;
        Width = width;
    }

    public static TemplateColumn Create(string key, double x, double width)
    {
        key = key?.Trim() ?? "";
        if (!ColumnKey().IsMatch(key)) throw new DomainException(TemplateErrors.ColumnInvalid);
        if (!double.IsFinite(x) || !double.IsFinite(width) || x < 0 || width < 12 || x + width > TemplateSpec.PageWidth + 0.5) throw new DomainException(TemplateErrors.ColumnInvalid);
        return new TemplateColumn(key, x, width);
    }

    [GeneratedRegex("^[a-z][a-z0-9-]{0,15}$")]
    private static partial Regex ColumnKey();
}

/// <summary>
/// A writing area of a template: where on the page the AI and the voice writer may put text, how they put it there (on lines, in rows, in cells)
/// and what it is called, so notes can be written under the printed headings the way a person would. It can also print its own guides (lines,
/// row dividers, markers, cell borders). A value object made through <see cref="Create"/>, which refuses anything outside the page or too small
/// to write in.
/// </summary>
public sealed partial record TemplateZone
{
    public const int MaxRows = 40;
    public const int MaxCells = 42;
    public const int MaxSpots = 12;
    public const int MaxTableColumns = 8;

    /// <summary>What the AI calls the area (lower-case letters, digits and dashes); what its text is sent to.</summary>
    public string Id { get; }

    /// <summary>The name printed or implied on the page; a Markdown heading of this name sends text here.</summary>
    public string Label { get; }

    public IReadOnlyList<string> Aliases { get; }

    /// <summary>What the area is for, in a few words, for the AI.</summary>
    public string Purpose { get; }

    public ZoneKind Kind { get; }
    public ZoneSit Sit { get; }

    /// <summary>The region it covers, in page pixels from the top left.</summary>
    public double X { get; }
    public double Y { get; }
    public double Width { get; }
    public double Height { get; }

    /// <summary>How many rows (<see cref="ZoneKind.Rows"/>) or cells (<see cref="ZoneKind.Cells"/>, <see cref="ZoneKind.Spots"/>) the area has; 1 for the others.</summary>
    public int Count { get; }

    /// <summary>How many columns the cells are in, and the gap between them.</summary>
    public int Columns { get; }
    public double Gap { get; }

    /// <summary>The distance between writing lines, for text that sits on lines.</summary>
    public double Rule { get; }

    /// <summary>Space left of the text, and above the first line, inside each row or cell.</summary>
    public double Inset { get; }
    public double Top { get; }

    public ZoneMarker Marker { get; }
    public ZoneKeys Keys { get; }
    public int FirstKey { get; }
    public ZoneTextSize MaxSize { get; }
    public bool Center { get; }

    /// <summary>Whether the area prints its own guides (writing lines, row dividers and markers, cell borders), in <see cref="Color"/>.</summary>
    public bool Guides { get; }
    public string Color { get; }
    public double Opacity { get; }

    /// <summary>The colour of the area's markers and numbers; the guide colour when null.</summary>
    public string? Accent { get; }

    /// <summary>Whether the area is on a dark or saturated fill, so its text is printed light.</summary>
    public bool Inverse { get; }

    /// <summary>Whether a printed label in the area (a part with the area's key) is hidden while text fills it.</summary>
    public bool Placeholder { get; }

    /// <summary>What a <see cref="ZoneKind.Box"/> holds: <c>text</c> and/or <c>code</c>.</summary>
    public IReadOnlyList<string> Accepts { get; }

    /// <summary>The printed columns of a table made of rows.</summary>
    public IReadOnlyList<TemplateColumn> TableColumns { get; }

    /// <summary>The boxes of a <see cref="ZoneKind.Spots"/> area.</summary>
    public IReadOnlyList<TemplateSpot> Spots { get; }

    // Private: every TemplateZone must go through Create. The JSON a template is stored as reads back through this constructor (an area saved
    // before the last six fields existed reads with their defaults).
    [JsonConstructor]
    private TemplateZone(
        string id, string label, IReadOnlyList<string> aliases, string purpose, ZoneKind kind, ZoneSit sit, double x, double y, double width, double height,
        int count, int columns, double gap, double rule, double inset, double top, ZoneMarker marker, ZoneKeys keys, int firstKey, ZoneTextSize maxSize,
        bool center, bool guides, string color, double opacity, string? accent, bool inverse, bool placeholder, IReadOnlyList<string>? accepts,
        IReadOnlyList<TemplateColumn>? tableColumns, IReadOnlyList<TemplateSpot>? spots)
    {
        Id = id;
        Label = label;
        Aliases = aliases ?? [];
        Purpose = purpose;
        Kind = kind;
        Sit = sit;
        X = x;
        Y = y;
        Width = width;
        Height = height;
        Count = count;
        Columns = columns;
        Gap = gap;
        Rule = rule;
        Inset = inset;
        Top = top;
        Marker = marker;
        Keys = keys;
        FirstKey = firstKey;
        MaxSize = maxSize;
        Center = center;
        Guides = guides;
        Color = color;
        Opacity = opacity;
        Accent = accent;
        Inverse = inverse;
        Placeholder = placeholder;
        Accepts = accepts ?? [];
        TableColumns = tableColumns ?? [];
        Spots = spots ?? [];
    }

    /// <summary>
    /// Makes one writing area. What a kind doesn't use is dropped, so two areas that behave the same are equal. Throws a
    /// <see cref="DomainException"/> with a message the admin can read when something is out of range.
    /// </summary>
    public static TemplateZone Create(
        string id, string label, string purpose, ZoneKind kind, double x, double y, double width, double height, ZoneSit sit = ZoneSit.Line,
        IEnumerable<string>? aliases = null, int count = 1, int columns = 1, double gap = 0, double rule = 0, double inset = 0, double top = 0,
        ZoneMarker marker = ZoneMarker.None, ZoneKeys keys = ZoneKeys.Index, int firstKey = 0, ZoneTextSize maxSize = ZoneTextSize.Lg, bool center = false,
        bool guides = false, string color = "#94a3b8", double opacity = 1, string? accent = null, bool inverse = false, bool placeholder = false,
        IEnumerable<string>? accepts = null, IEnumerable<TemplateColumn>? tableColumns = null, IEnumerable<TemplateSpot>? spots = null)
    {
        id = id?.Trim() ?? "";
        if (!IdPattern().IsMatch(id)) throw new DomainException(TemplateErrors.ZoneIdInvalid);

        label = label?.Trim() ?? "";
        if (label.Length is 0 or > 40 || label.Any(char.IsControl)) throw new DomainException(TemplateErrors.ZoneLabelInvalid);

        purpose = purpose?.Trim() ?? "";
        if (purpose.Length is 0 or > 120 || purpose.Any(char.IsControl)) throw new DomainException(TemplateErrors.ZonePurposeInvalid);

        var names = (aliases ?? []).Select(a => a?.Trim() ?? "").Where(a => a.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (names.Count > 6 || names.Any(a => a.Length > 30 || a.Any(char.IsControl))) throw new DomainException(TemplateErrors.ZoneAliasesInvalid);

        if (!Enum.IsDefined(kind) || !Enum.IsDefined(sit) || !Enum.IsDefined(marker) || !Enum.IsDefined(keys) || !Enum.IsDefined(maxSize))
            throw new DomainException(TemplateErrors.ZoneKindUnknown);
        if (!double.IsFinite(inset) || !double.IsFinite(top) || inset < 0 || inset > 400 || top < 0 || top > 400) throw new DomainException(TemplateErrors.ZoneInsetInvalid);
        if (!double.IsFinite(opacity) || opacity < 0.05 || opacity > 1) throw new DomainException(TemplateErrors.OpacityInvalid);
        color = TemplateLayer.NormalizeColor(color) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        accent = string.IsNullOrWhiteSpace(accent) ? null : TemplateLayer.NormalizeColor(accent) ?? throw new DomainException(TemplateErrors.ColorInvalid);

        if (kind == ZoneKind.Spots)
        {
            var places = (spots ?? []).ToList();
            if (places.Count is < 1 or > MaxSpots) throw new DomainException(TemplateErrors.SpotsCountInvalid);
            if (places.Select(s => s.Key).Distinct().Count() != places.Count) throw new DomainException(TemplateErrors.SpotInvalid);
            // The area is the box all its spots fit in.
            (x, y) = (places.Min(s => s.X), places.Min(s => s.Y));
            (width, height) = (places.Max(s => s.X + s.Width) - x, places.Max(s => s.Y + s.Height) - y);
            if (keys == ZoneKeys.Hours) keys = ZoneKeys.Index;
            CheckKeys(keys, 0, places.Count);
            // Text in a box sits on the box's top, its middle, or on lines (a ruled card).
            sit = sit is ZoneSit.Middle or ZoneSit.Line ? sit : ZoneSit.Top;
            rule = sit == ZoneSit.Line ? CheckRule(rule, 28) : 0;
            return new TemplateZone(id, label, names, purpose, kind, sit, x, y, width, height, places.Count, 1, 0, rule, inset, top, ZoneMarker.None, keys, 0,
                maxSize, center, guides, color, opacity, accent, inverse, placeholder, null, null, places);
        }

        if (!TemplateLayer.RegionFits(x, y, width, height)) throw new DomainException(TemplateErrors.RegionInvalid);

        switch (kind)
        {
            case ZoneKind.Flow:
            case ZoneKind.Field:
                // One area with no rows: lines, or the top of the box when it is a block.
                sit = kind == ZoneKind.Field || sit == ZoneSit.Line ? ZoneSit.Line : ZoneSit.Top;
                rule = sit == ZoneSit.Line ? CheckRule(rule, kind == ZoneKind.Field ? 36 : 32) : 0;
                return new TemplateZone(id, label, names, purpose, kind, sit, x, y, width, height, 1, 1, 0, rule, inset, top, ZoneMarker.None, ZoneKeys.Index, 0,
                    maxSize, center, guides, color, opacity, accent, inverse, false, null, null, null);

            case ZoneKind.Box:
                var held = (accepts ?? []).Select(a => a?.Trim().ToLowerInvariant() ?? "").Distinct().ToList();
                if (held.Count == 0) held.Add("text");
                if (held.Any(a => a is not ("text" or "code"))) throw new DomainException(TemplateErrors.ZoneAcceptsInvalid);
                sit = sit == ZoneSit.Middle ? sit : ZoneSit.Top;
                return new TemplateZone(id, label, names, purpose, kind, sit, x, y, width, height, 1, 1, 0, 0, inset, top, ZoneMarker.None, ZoneKeys.Index, 0,
                    maxSize, center, guides, color, opacity, accent, inverse, placeholder, held, null, null);

            case ZoneKind.Rows:
                if (count is < 1 or > MaxRows) throw new DomainException(TemplateErrors.ZoneCountInvalid);
                if (height / count < 12) throw new DomainException(TemplateErrors.ZoneTooSmall);
                sit = sit is ZoneSit.Top or ZoneSit.Middle ? sit : ZoneSit.Row;
                CheckKeys(keys, firstKey, count);
                var table = (tableColumns ?? []).ToList();
                if (table.Count > MaxTableColumns || table.Select(c => c.Key).Distinct().Count() != table.Count) throw new DomainException(TemplateErrors.ColumnInvalid);
                return new TemplateZone(id, label, names, purpose, kind, sit, x, y, width, height, count, 1, 0, 0, inset, top, marker, keys, keys == ZoneKeys.Hours ? firstKey : 0,
                    maxSize, center, guides, color, opacity, accent, inverse, false, null, table, null);

            default:
                if (count is < 1 or > MaxCells) throw new DomainException(TemplateErrors.ZoneCountInvalid);
                if (columns is < 1 or > 8 || !double.IsFinite(gap) || gap < 0 || gap > 40) throw new DomainException(TemplateErrors.ZoneColumnsInvalid);
                var rows = (count + columns - 1) / columns;
                if ((width - gap * (columns - 1)) / columns < 12 || (height - gap * (rows - 1)) / rows < 12) throw new DomainException(TemplateErrors.ZoneTooSmall);
                sit = sit is ZoneSit.Middle or ZoneSit.Line ? sit : ZoneSit.Top;
                rule = sit == ZoneSit.Line ? CheckRule(rule, 28) : 0;
                CheckKeys(keys, firstKey, count);
                return new TemplateZone(id, label, names, purpose, kind, sit, x, y, width, height, count, columns, gap, rule, inset, top, ZoneMarker.None, keys,
                    keys == ZoneKeys.Hours ? firstKey : 0, maxSize, center, guides, color, opacity, accent, inverse, placeholder, null, null, null);
        }
    }

    private static double CheckRule(double rule, double fallback)
    {
        if (rule == 0) return fallback;
        if (!double.IsFinite(rule) || rule < 8 || rule > 80) throw new DomainException(TemplateErrors.ZoneRuleInvalid);
        return rule;
    }

    private static void CheckKeys(ZoneKeys keys, int firstKey, int count)
    {
        var fits = keys switch
        {
            ZoneKeys.Hours => firstKey >= 0 && firstKey + count - 1 <= 23,
            ZoneKeys.Weekdays => count <= 7,
            ZoneKeys.Days => count <= 31,
            _ => true,
        };
        if (!fits) throw new DomainException(TemplateErrors.ZoneKeysInvalid);
    }

    /// <summary>Two areas are the same when they behave the same (a record compares its lists by reference, so the items are compared one by one).</summary>
    public bool Equals(TemplateZone? other) =>
        other is not null && Id == other.Id && Label == other.Label && Purpose == other.Purpose && Kind == other.Kind && Sit == other.Sit
        && X == other.X && Y == other.Y && Width == other.Width && Height == other.Height && Count == other.Count && Columns == other.Columns
        && Gap == other.Gap && Rule == other.Rule && Inset == other.Inset && Top == other.Top && Marker == other.Marker && Keys == other.Keys
        && FirstKey == other.FirstKey && MaxSize == other.MaxSize && Center == other.Center && Guides == other.Guides && Color == other.Color
        && Opacity == other.Opacity && Accent == other.Accent && Inverse == other.Inverse && Placeholder == other.Placeholder
        && Aliases.SequenceEqual(other.Aliases) && Accepts.SequenceEqual(other.Accepts) && TableColumns.SequenceEqual(other.TableColumns) && Spots.SequenceEqual(other.Spots);

    public override int GetHashCode() => HashCode.Combine(Id, Label, Kind, X, Y, Width, Height);

    [GeneratedRegex("^[a-z][a-z0-9-]{0,23}$")]
    private static partial Regex IdPattern();
}
