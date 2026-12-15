namespace KaiNoteBook.Domain.Common;

/// <summary>Error messages shared across bounded contexts (not specific to Notebooks, Users, ...).</summary>
public static class CommonErrors
{
    public static string EmailInvalid(string email) => $"\"{email}\" is not a valid email address.";

    public static string CurrencyInvalid(string currency) => $"\"{currency}\" is not a three-letter currency code.";

    public const string MoneyNegative = "An amount of money can't be negative.";

    public static string MoneyCurrenciesDiffer(string left, string right) => $"Can't combine {left} with {right}.";
}
