namespace KaiNoteBook.Domain.Common;

/// <summary>Error messages shared across bounded contexts (not specific to Notebooks, Users, ...).</summary>
public static class CommonErrors
{
    public static string EmailInvalid(string email) => $"\"{email}\" is not a valid email address.";
}
