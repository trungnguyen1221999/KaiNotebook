namespace KaiNoteBook.Application.Demo;

/// <summary>Messages for the admin demo, safe to show the visitor.</summary>
public static class DemoErrors
{
    public const string Disabled = "The admin demo is not available here.";
    public const string TooMany = "Too many demo sessions were started from your network. Try again later.";
    public const string NotAllowed = "Disabled in the demo.";
    public static string TooManyTemplates(int max) => $"The demo can hold {max} templates. Delete one to make another.";
    public const string NotYours = "In the demo you can only change the templates you made.";
}
