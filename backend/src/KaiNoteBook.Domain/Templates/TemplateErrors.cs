namespace KaiNoteBook.Domain.Templates;

/// <summary>Error messages for admin-made page templates, centralized so wording only needs to change here.</summary>
public static class TemplateErrors
{
    public const string NameRequired = "A template needs a name.";
    public const string EmojiRequired = "A template needs an emoji for its notebook badge.";
    public const string CategoryUnknown = "That category doesn't exist.";
    public const string ColorInvalid = "A colour has to be written like #1a2b3c.";
    public const string RegionInvalid = "A part of the page has to be inside the page and have a size.";
    public const string SpacingInvalid = "The spacing has to be between 6 and 200 pixels.";
    public const string ThicknessInvalid = "The line thickness has to be between 0.25 and 10 pixels.";
    public const string DotSizeInvalid = "The dot size has to be between 1 and 12 pixels.";
    public const string RadiusInvalid = "The corner radius has to be between 0 and 80 pixels.";
    public const string BoxNeedsLookInvalid = "A box needs a fill or a border, or it can't be seen.";
    public const string LabelTextInvalid = "A label needs some text, at most 80 characters.";
    public const string FontSizeInvalid = "The text size has to be between 8 and 72.";
    public const string OpacityInvalid = "The strength has to be between 5% and 100%.";

    public static string NameTooLong(int max) => $"A template's name can be at most {max} characters.";
    public static string DescriptionTooLong(int max) => $"A template's description can be at most {max} characters.";
    public static string TooManyLayers(int max) => $"A template can have at most {max} parts.";
}
