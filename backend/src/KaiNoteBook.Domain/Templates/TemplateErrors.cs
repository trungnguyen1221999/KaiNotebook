namespace KaiNoteBook.Domain.Templates;

/// <summary>Error messages for admin-made page templates, centralized so wording only needs to change here.</summary>
public static class TemplateErrors
{
    public const string NameRequired = "A template needs a name.";
    public const string EmojiRequired = "A template needs an emoji for its notebook badge.";
    public const string CategoryUnknown = "That category doesn't exist.";
    public const string ColorInvalid = "A colour has to be written like #1a2b3c (or #1a2b3c80 with some transparency), and a pair like #ffffff|#18181b gives one for the light themes and one for the dark.";
    public const string KeyInvalid = "A name for something people can rename or move has to start with a letter and use only lower-case letters, digits, colons and dashes (at most 24 characters).";
    public const string ConnectorKeysInvalid = "A connector has to join two different named parts.";
    public const string RotationInvalid = "A turn has to be between -10 and 10 degrees.";
    public const string TrackingInvalid = "The letter spacing has to be between 0 and 0.5.";
    public const string RegionInvalid = "A part of the page has to be inside the page and have a size.";
    public const string SpacingInvalid = "The spacing has to be between 6 and 200 pixels.";
    public const string ThicknessInvalid = "The line thickness has to be between 0.25 and 10 pixels.";
    public const string DotSizeInvalid = "The dot size has to be between 1 and 12 pixels.";
    public const string RadiusInvalid = "The corner radius has to be between 0 and 80 pixels.";
    public const string BoxNeedsLookInvalid = "A box needs a fill or a border, or it can't be seen.";
    public const string LabelTextInvalid = "A label needs some text, at most 80 characters.";
    public const string FontSizeInvalid = "The text size has to be between 8 and 72.";
    public const string OpacityInvalid = "The strength has to be between 5% and 100%.";
    public const string ZoneIdInvalid = "A section's id has to start with a letter and use only lower-case letters, digits and dashes (at most 24 characters).";
    public const string ZoneIdDuplicate = "Two sections have the same id.";
    public const string ZoneLabelInvalid = "A section needs a label of at most 40 characters.";
    public const string ZonePurposeInvalid = "A section needs a short purpose (at most 120 characters) so the AI knows what to write in it.";
    public const string ZoneAliasesInvalid = "A section can have at most 6 other names, each at most 30 characters.";
    public const string ZoneKindUnknown = "A section's kind or way of seating text isn't known.";
    public const string ZoneRuleInvalid = "The distance between a section's writing lines has to be between 8 and 80 pixels.";
    public const string ZoneCountInvalid = "A section can have 1 to 40 rows, or 1 to 42 cells.";
    public const string ZoneColumnsInvalid = "A section's cells can be in 1 to 8 columns, with a gap of 0 to 40 pixels.";
    public const string ZoneTooSmall = "A row or cell would be too small to write in; make the section bigger or give it fewer rows.";
    public const string ZoneKeysInvalid = "Hours, weekdays and days only fit rows or cells they have enough room for (hours 0 to 23, up to 7 weekdays, up to 31 days).";
    public const string ZoneInsetInvalid = "A section's indent and top space have to be between 0 and 400 pixels.";
    public const string TitleZoneUnknown = "The title has to go to a section that exists.";
    public const string SpotInvalid = "A box of a section needs its own short name (letters, digits, colons and dashes) and a size of at least 12 pixels on the page.";
    public const string SpotsCountInvalid = "A section of separate boxes can have 1 to 12 of them.";
    public const string ColumnInvalid = "A table column needs its own short name, a width of at least 12 pixels and a place on the page (up to 8 columns).";
    public const string ZoneAcceptsInvalid = "A printed box can hold text, code, or both.";
    public const string GuidanceInvalid = "The note to the AI can be at most 800 characters.";

    public static string TooManyZones(int max) => $"A template can have at most {max} sections.";
    public static string NameTooLong(int max) => $"A template's name can be at most {max} characters.";
    public static string DescriptionTooLong(int max) => $"A template's description can be at most {max} characters.";
    public static string TooManyLayers(int max) => $"A template can have at most {max} parts.";
}
