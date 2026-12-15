namespace KaiNoteBook.Domain.Common;

/// <summary>
/// An amount of money together with its currency, so one can never be added to or compared with the other by accident. A value object: it
/// has no identity, two with the same amount and currency are equal, and it can only be made through <see cref="Create"/>, so an invalid one
/// can never exist. The amount is rounded to the currency's own decimals (cents for EUR, none for JPY). Shared across bounded contexts, so it
/// lives in Common.
/// </summary>
public sealed record Money
{
    // Currencies with no decimals, and the few with three; everything else has two.
    private static readonly HashSet<string> ZeroDecimal = ["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"];
    private static readonly HashSet<string> ThreeDecimal = ["BHD", "JOD", "KWD", "OMR", "TND"];

    /// <summary>The amount in whole units of the currency (29.99 for twenty-nine euros ninety-nine). Never negative.</summary>
    public decimal Amount { get; }

    /// <summary>The three-letter ISO 4217 code, upper case.</summary>
    public string Currency { get; }

    // Private: every Money must go through Create, so an invalid one can never exist.
    private Money(decimal amount, string currency)
    {
        Amount = amount;
        Currency = currency;
    }

    /// <summary>Makes an amount of money. The currency must be a three-letter code and the amount can't be negative; the amount is rounded to the currency's decimals.</summary>
    public static Money Create(decimal amount, string currency)
    {
        var code = (currency ?? string.Empty).Trim().ToUpperInvariant();
        if (code.Length != 3 || !code.All(char.IsAsciiLetterUpper)) throw new DomainException(CommonErrors.CurrencyInvalid(currency ?? string.Empty));
        if (amount < 0) throw new DomainException(CommonErrors.MoneyNegative);
        return new Money(Math.Round(amount, DecimalPlaces(code), MidpointRounding.AwayFromZero), code);
    }

    public static Money Zero(string currency) => Create(0m, currency);

    /// <summary>How many digits follow the decimal point in <paramref name="currency"/> (a three-letter code, any case).</summary>
    public static int DecimalPlaces(string currency)
    {
        var code = currency.Trim().ToUpperInvariant();
        return ZeroDecimal.Contains(code) ? 0 : ThreeDecimal.Contains(code) ? 3 : 2;
    }

    public bool IsZero => Amount == 0m;

    public static Money operator +(Money left, Money right)
    {
        SameCurrency(left, right);
        return Create(left.Amount + right.Amount, left.Currency);
    }

    /// <summary>Takes one amount from another. Money can't be negative, so taking more than there is fails; to compare two amounts that may differ either way use <see cref="Difference"/>.</summary>
    public static Money operator -(Money left, Money right)
    {
        SameCurrency(left, right);
        return Create(left.Amount - right.Amount, left.Currency);
    }

    /// <summary>How much more or less this is than <paramref name="other"/>: positive when this is larger, negative when smaller. A plain number, since the result may be below zero.</summary>
    public decimal Difference(Money other)
    {
        SameCurrency(this, other);
        return Amount - other.Amount;
    }

    /// <summary>This amount times <paramref name="factor"/> (not negative), rounded to the currency's decimals.</summary>
    public Money Times(decimal factor) => Create(Amount * factor, Currency);

    public override string ToString() => $"{Amount.ToString($"F{DecimalPlaces(Currency)}", System.Globalization.CultureInfo.InvariantCulture)} {Currency}";

    private static void SameCurrency(Money left, Money right)
    {
        if (left.Currency != right.Currency) throw new DomainException(CommonErrors.MoneyCurrenciesDiffer(left.Currency, right.Currency));
    }
}
