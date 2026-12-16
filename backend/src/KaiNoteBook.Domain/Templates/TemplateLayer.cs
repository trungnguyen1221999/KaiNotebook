using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Templates;

/// <summary>What one part of a template draws.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum TemplateLayerKind
{
    /// <summary>Ruled horizontal lines, <see cref="TemplateLayer.Spacing"/> apart, across a region.</summary>
    Lines,

    /// <summary>A grid of squares, <see cref="TemplateLayer.Spacing"/> wide, over a region.</summary>
    Grid,

    /// <summary>A dot grid, the dots <see cref="TemplateLayer.Spacing"/> apart, over a region.</summary>
    Dots,

    /// <summary>A filled and/or outlined rectangle, for a panel or a section.</summary>
    Box,

    /// <summary>A line of printed text.</summary>
    Label,

    /// <summary>A filled and/or outlined ellipse that fills its region.</summary>
    Ellipse,

    /// <summary>A curved line from the middle of one keyed part to the middle of another, that follows them when a person moves them.</summary>
    Connector,
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum TemplateTextAlign
{
    Left,
    Center,
    Right,
}

/// <summary>
/// One part of a page template: ruled lines, a grid, dots, a box, an ellipse, a label or a connector, in a region of the page (a page is 816×1056
/// pixels). Only these basic things exist, so a template is plain data the page draws: it can never carry HTML, SVG or a script. A value object
/// made through <see cref="Create"/>, which refuses anything outside the page or out of range.
/// </summary>
/// <remarks>
/// A colour is <c>#rrggbb</c> (or <c>#rrggbbaa</c> with some transparency), or two of them joined by <c>|</c>: the first for the light themes and
/// the second for the dark one. A part with a <see cref="Key"/> is a part a person can rename, hide or move (every part with the same key moves together).
/// </remarks>
public sealed partial record TemplateLayer
{
    public const int MaxKeyLength = 24;

    public TemplateLayerKind Kind { get; }

    /// <summary>The region it covers, in page pixels from the top left.</summary>
    public double X { get; }
    public double Y { get; }
    public double Width { get; }
    public double Height { get; }

    /// <summary>Lines, grid, dots, box or ellipse border, text or connector colour.</summary>
    public string Color { get; }

    /// <summary>A box's or ellipse's fill, or null for none.</summary>
    public string? Fill { get; }

    /// <summary>For lines, grid and dots: the distance between them.</summary>
    public double Spacing { get; }

    /// <summary>Line thickness (lines, grid, borders, connectors; 0 for no border), or a dot's diameter.</summary>
    public double Thickness { get; }

    /// <summary>A box's corner radius.</summary>
    public double Radius { get; }

    /// <summary>A label's text.</summary>
    public string? Text { get; }

    public int FontSize { get; }
    public bool Bold { get; }
    public TemplateTextAlign Align { get; }

    /// <summary>How strong it is drawn, from 0.05 to 1.</summary>
    public double Opacity { get; }

    /// <summary>What a person can rename, hide or move this part as (parts with the same key go together), or null for a part that stays put.</summary>
    public string? Key { get; }

    /// <summary>Whether a border or connector is dashed.</summary>
    public bool Dashed { get; }

    /// <summary>How far a box, ellipse or label is turned, in degrees (-10 to 10).</summary>
    public double Rotation { get; }

    /// <summary>A label's letter spacing in em (0 to 0.5), whether it is printed in capitals, and whether it is monospaced.</summary>
    public double Tracking { get; }
    public bool Uppercase { get; }
    public bool Mono { get; }

    /// <summary>Whether a box or ellipse casts a soft shadow.</summary>
    public bool Shadow { get; }

    /// <summary>The keys of the parts a connector joins.</summary>
    public string? From { get; }
    public string? To { get; }

    /// <summary>Whether a person can drag the keyed part (with everything that has its key) to somewhere else on the page.</summary>
    public bool Movable { get; }

    // Private: every TemplateLayer must go through Create. The JSON a template is stored as reads back through this constructor (a layer saved
    // before the last nine fields existed reads with their defaults).
    [JsonConstructor]
    private TemplateLayer(
        TemplateLayerKind kind, double x, double y, double width, double height, string color, string? fill, double spacing, double thickness,
        double radius, string? text, int fontSize, bool bold, TemplateTextAlign align, double opacity, string? key, bool dashed, double rotation,
        double tracking, bool uppercase, bool mono, bool shadow, string? from, string? to, bool movable)
    {
        Kind = kind;
        X = x;
        Y = y;
        Width = width;
        Height = height;
        Color = color;
        Fill = fill;
        Spacing = spacing;
        Thickness = thickness;
        Radius = radius;
        Text = text;
        FontSize = fontSize;
        Bold = bold;
        Align = align;
        Opacity = opacity;
        Key = key;
        Dashed = dashed;
        Rotation = rotation;
        Tracking = tracking;
        Uppercase = uppercase;
        Mono = mono;
        Shadow = shadow;
        From = from;
        To = to;
        Movable = movable;
    }

    /// <summary>
    /// Makes one part. What a kind doesn't use is dropped, so two parts that draw the same are equal. Throws a <see cref="DomainException"/>
    /// with a message the admin can read when something is out of range.
    /// </summary>
    public static TemplateLayer Create(
        TemplateLayerKind kind, double x, double y, double width, double height, string color, string? fill = null, double spacing = 0,
        double thickness = 0, double radius = 0, string? text = null, int fontSize = 0, bool bold = false, TemplateTextAlign align = TemplateTextAlign.Left,
        double opacity = 1, string? key = null, bool dashed = false, double rotation = 0, double tracking = 0, bool uppercase = false, bool mono = false,
        bool shadow = false, string? from = null, string? to = null, bool movable = false)
    {
        if (!Enum.IsDefined(kind)) throw new DomainException(TemplateErrors.RegionInvalid);
        if (!Enum.IsDefined(align)) align = TemplateTextAlign.Left;
        if (kind == TemplateLayerKind.Connector) (x, y, width, height) = (0, 0, TemplateSpec.PageWidth, TemplateSpec.PageHeight);
        if (!RegionFits(x, y, width, height)) throw new DomainException(TemplateErrors.RegionInvalid);
        if (!double.IsFinite(opacity) || opacity < 0.05 || opacity > 1) throw new DomainException(TemplateErrors.OpacityInvalid);

        color = NormalizeColor(color) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        var normalizedFill = string.IsNullOrWhiteSpace(fill) ? null : NormalizeColor(fill) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        key = NormalizeKey(key);

        switch (kind)
        {
            case TemplateLayerKind.Lines:
            case TemplateLayerKind.Grid:
                CheckSpacing(spacing);
                if (!double.IsFinite(thickness) || thickness < 0.25 || thickness > 10) throw new DomainException(TemplateErrors.ThicknessInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, spacing, thickness, 0, null, 0, false, TemplateTextAlign.Left, opacity, key, false, 0, 0, false, false, false, null, null, false);

            case TemplateLayerKind.Dots:
                CheckSpacing(spacing);
                if (!double.IsFinite(thickness) || thickness < 1 || thickness > 12) throw new DomainException(TemplateErrors.DotSizeInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, spacing, thickness, 0, null, 0, false, TemplateTextAlign.Left, opacity, key, false, 0, 0, false, false, false, null, null, false);

            case TemplateLayerKind.Box:
            case TemplateLayerKind.Ellipse:
                if (!double.IsFinite(thickness) || thickness < 0 || thickness > 10) throw new DomainException(TemplateErrors.ThicknessInvalid);
                if (kind == TemplateLayerKind.Box && (!double.IsFinite(radius) || radius < 0 || radius > 80)) throw new DomainException(TemplateErrors.RadiusInvalid);
                if (normalizedFill is null && thickness == 0) throw new DomainException(TemplateErrors.BoxNeedsLookInvalid);
                CheckRotation(rotation);
                return new TemplateLayer(kind, x, y, width, height, color, normalizedFill, 0, thickness, kind == TemplateLayerKind.Box ? radius : 0, null, 0, false, TemplateTextAlign.Left, opacity,
                    key, dashed && thickness > 0, rotation, 0, false, false, shadow, null, null, movable && key is not null);

            case TemplateLayerKind.Connector:
                if (!double.IsFinite(thickness) || thickness < 0.25 || thickness > 10) throw new DomainException(TemplateErrors.ThicknessInvalid);
                from = NormalizeKey(from);
                to = NormalizeKey(to);
                if (from is null || to is null || from == to) throw new DomainException(TemplateErrors.ConnectorKeysInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, 0, thickness, 0, null, 0, false, TemplateTextAlign.Left, opacity, null, dashed, 0, 0, false, false, false, from, to, false);

            default:
                text = text?.Trim();
                if (string.IsNullOrEmpty(text) || text.Length > 80 || text.Any(char.IsControl)) throw new DomainException(TemplateErrors.LabelTextInvalid);
                if (fontSize < 8 || fontSize > 72) throw new DomainException(TemplateErrors.FontSizeInvalid);
                CheckRotation(rotation);
                if (!double.IsFinite(tracking) || tracking < 0 || tracking > 0.5) throw new DomainException(TemplateErrors.TrackingInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, 0, 0, 0, text, fontSize, bold, align, opacity, key, false, rotation, tracking, uppercase, mono, false, null, null, movable && key is not null);
        }
    }

    /// <summary>Whether a region has a size and lies inside the page (half a pixel of slack for rounding).</summary>
    internal static bool RegionFits(double x, double y, double width, double height) =>
        double.IsFinite(x) && double.IsFinite(y) && double.IsFinite(width) && double.IsFinite(height)
        && x >= 0 && y >= 0 && width > 0 && height > 0
        && x + width <= TemplateSpec.PageWidth + 0.5 && y + height <= TemplateSpec.PageHeight + 0.5;

    private static void CheckSpacing(double spacing)
    {
        if (!double.IsFinite(spacing) || spacing < 6 || spacing > 200) throw new DomainException(TemplateErrors.SpacingInvalid);
    }

    private static void CheckRotation(double rotation)
    {
        if (!double.IsFinite(rotation) || rotation < -10 || rotation > 10) throw new DomainException(TemplateErrors.RotationInvalid);
    }

    /// <summary>A key as it is kept (trimmed; null for none), or a <see cref="DomainException"/> if it isn't a readable one.</summary>
    internal static string? NormalizeKey(string? value)
    {
        var key = value?.Trim();
        if (string.IsNullOrEmpty(key)) return null;
        return KeyPattern().IsMatch(key) ? key : throw new DomainException(TemplateErrors.KeyInvalid);
    }

    /// <summary>
    /// A colour as it is kept: lower-case <c>#rrggbb</c> or <c>#rrggbbaa</c>, or two of those joined by <c>|</c> (light, then dark); null if it isn't one.
    /// </summary>
    internal static string? NormalizeColor(string? value)
    {
        var parts = value?.Trim().Split('|');
        if (parts is null || parts.Length is 0 or > 2) return null;
        var colors = new List<string>(2);
        foreach (var part in parts)
        {
            var color = part.Trim();
            if (!HexColor().IsMatch(color)) return null;
            colors.Add(color.ToLowerInvariant());
        }

        return string.Join('|', colors);
    }

    /// <summary>Whether a colour is one single colour for every theme.</summary>
    internal static bool IsPlain(string color) => !color.Contains('|');

    [GeneratedRegex("^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$")]
    private static partial Regex HexColor();

    [GeneratedRegex("^[a-z][a-z0-9:-]{0,23}$")]
    private static partial Regex KeyPattern();
}
