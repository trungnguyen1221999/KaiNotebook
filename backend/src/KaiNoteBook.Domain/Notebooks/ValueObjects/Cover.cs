using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;

namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// The 16 preset cover gradients from frontend/lib/notebooks/covers.ts.
/// A closed set today — add a case here (and in the frontend catalog) to add one.
/// </summary>
public enum CoverPreset
{
    Indigo,
    Ocean,
    Sunset,
    Forest,
    Amber,
    Midnight,
    Lavender,
    Rose,
    Mint,
    Cobalt,
    Citrus,
    Berry,
    Coral,
    Graphite,
    Lagoon,
    Ember,
}

/// <summary>
/// A notebook's cover: either a preset gradient, or a custom uploaded image,
/// which always wins when present. Ported from the `cover` and
/// `cover_image_key` columns on the `notebooks` table.
/// </summary>
public sealed record Cover
{
    public CoverPreset Preset { get; }

    /// <summary>Object storage key of a user-uploaded cover image, if any.</summary>
    public string? CustomImageKey { get; }

    public bool HasCustomImage => CustomImageKey is not null;

    // Private: every Cover must go through Create, so an invalid one can never exist.
    private Cover(CoverPreset preset, string? customImageKey)
    {
        Preset = preset;
        CustomImageKey = customImageKey;
    }

    /// <summary>Creates a cover from a preset gradient, with no custom image.</summary>
    public static Cover Create(CoverPreset preset) => new(preset, null);

    /// <summary>
    /// Creates a cover backed by a custom uploaded image.
    /// <paramref name="fallbackPreset"/> is shown if the image is ever removed.
    /// </summary>
    public static Cover Create(string customImageKey, CoverPreset fallbackPreset = CoverPreset.Indigo)
    {
        if (string.IsNullOrWhiteSpace(customImageKey)) throw new DomainException(NotebookErrors.CoverImageKeyRequired);
        return new Cover(fallbackPreset, customImageKey.Trim());
    }

    public static Cover Default => Create(CoverPreset.Indigo);
}
