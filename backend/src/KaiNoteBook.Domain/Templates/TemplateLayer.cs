using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Templates;

/// <summary>What one part of an admin-made template draws.</summary>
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
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum TemplateTextAlign
{
    Left,
    Center,
    Right,
}

/// <summary>
/// One part of an admin-made page template: ruled lines, a grid, dots, a box or a label, in a region of the page (a page is 816×1056 pixels).
/// Only these basic things exist, so a template is plain data the page draws: it can never carry HTML, SVG or a script. A value object made
/// through <see cref="Create"/>, which refuses anything outside the page or out of range.
/// </summary>
public sealed partial record TemplateLayer
{
    public TemplateLayerKind Kind { get; }

    /// <summary>The region it covers, in page pixels from the top left.</summary>
    public double X { get; }
    public double Y { get; }
    public double Width { get; }
    public double Height { get; }

    /// <summary>Lines, grid, dots, box border or text colour, as <c>#rrggbb</c>.</summary>
    public string Color { get; }

    /// <summary>A box's fill, as <c>#rrggbb</c>, or null for none.</summary>
    public string? Fill { get; }

    /// <summary>For lines, grid and dots: the distance between them.</summary>
    public double Spacing { get; }

    /// <summary>Line thickness (lines, grid, box border; 0 for no border), or a dot's diameter.</summary>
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

    // Private: every TemplateLayer must go through Create. The JSON a template is stored as reads back through this constructor.
    [JsonConstructor]
    private TemplateLayer(
        TemplateLayerKind kind, double x, double y, double width, double height, string color, string? fill, double spacing, double thickness,
        double radius, string? text, int fontSize, bool bold, TemplateTextAlign align, double opacity)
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
    }

    /// <summary>
    /// Makes one part. What a kind doesn't use is dropped, so two parts that draw the same are equal. Throws a <see cref="DomainException"/>
    /// with a message the admin can read when something is out of range.
    /// </summary>
    public static TemplateLayer Create(
        TemplateLayerKind kind, double x, double y, double width, double height, string color, string? fill = null, double spacing = 0,
        double thickness = 0, double radius = 0, string? text = null, int fontSize = 0, bool bold = false, TemplateTextAlign align = TemplateTextAlign.Left,
        double opacity = 1)
    {
        if (!Enum.IsDefined(kind)) throw new DomainException(TemplateErrors.RegionInvalid);
        if (!Enum.IsDefined(align)) align = TemplateTextAlign.Left;
        if (!double.IsFinite(x) || !double.IsFinite(y) || !double.IsFinite(width) || !double.IsFinite(height)
            || x < 0 || y < 0 || width <= 0 || height <= 0
            || x + width > TemplateSpec.PageWidth + 0.5 || y + height > TemplateSpec.PageHeight + 0.5)
            throw new DomainException(TemplateErrors.RegionInvalid);
        if (!double.IsFinite(opacity) || opacity < 0.05 || opacity > 1) throw new DomainException(TemplateErrors.OpacityInvalid);

        color = NormalizeColor(color) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        var normalizedFill = string.IsNullOrWhiteSpace(fill) ? null : NormalizeColor(fill) ?? throw new DomainException(TemplateErrors.ColorInvalid);

        switch (kind)
        {
            case TemplateLayerKind.Lines:
            case TemplateLayerKind.Grid:
                CheckSpacing(spacing);
                if (!double.IsFinite(thickness) || thickness < 0.25 || thickness > 10) throw new DomainException(TemplateErrors.ThicknessInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, spacing, thickness, 0, null, 0, false, TemplateTextAlign.Left, opacity);

            case TemplateLayerKind.Dots:
                CheckSpacing(spacing);
                if (!double.IsFinite(thickness) || thickness < 1 || thickness > 12) throw new DomainException(TemplateErrors.DotSizeInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, spacing, thickness, 0, null, 0, false, TemplateTextAlign.Left, opacity);

            case TemplateLayerKind.Box:
                if (!double.IsFinite(thickness) || thickness < 0 || thickness > 10) throw new DomainException(TemplateErrors.ThicknessInvalid);
                if (!double.IsFinite(radius) || radius < 0 || radius > 80) throw new DomainException(TemplateErrors.RadiusInvalid);
                if (normalizedFill is null && thickness == 0) throw new DomainException(TemplateErrors.BoxNeedsLookInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, normalizedFill, 0, thickness, radius, null, 0, false, TemplateTextAlign.Left, opacity);

            default:
                text = text?.Trim();
                if (string.IsNullOrEmpty(text) || text.Length > 80 || text.Any(char.IsControl)) throw new DomainException(TemplateErrors.LabelTextInvalid);
                if (fontSize < 8 || fontSize > 72) throw new DomainException(TemplateErrors.FontSizeInvalid);
                return new TemplateLayer(kind, x, y, width, height, color, null, 0, 0, 0, text, fontSize, bold, align, opacity);
        }
    }

    private static void CheckSpacing(double spacing)
    {
        if (!double.IsFinite(spacing) || spacing < 6 || spacing > 200) throw new DomainException(TemplateErrors.SpacingInvalid);
    }

    /// <summary>A colour as lower-case <c>#rrggbb</c>, or null if it isn't one.</summary>
    internal static string? NormalizeColor(string? value)
    {
        var color = value?.Trim();
        return color is not null && HexColor().IsMatch(color) ? color.ToLowerInvariant() : null;
    }

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColor();
}
