namespace KaiNoteBook.Domain.Common;

/// <summary>
/// The outcome of an operation that can fail in an expected way (validation,
/// a business rule) without throwing — for use in the Application layer's
/// use cases, not inside entities themselves.
/// </summary>
public class Result
{
    public bool IsSuccess { get; }
    public bool IsFailure => !IsSuccess;
    public string? Error { get; }

    protected Result(bool isSuccess, string? error)
    {
        if (isSuccess && error is not null) throw new InvalidOperationException("A successful result can't have an error.");
        if (!isSuccess && error is null) throw new InvalidOperationException("A failed result needs an error.");
        IsSuccess = isSuccess;
        Error = error;
    }

    public static Result Success() => new(true, null);
    public static Result Failure(string error) => new(false, error);

    public static Result<T> Success<T>(T value) => new(value, true, null);
    public static Result<T> Failure<T>(string error) => new(default, false, error);
}

/// <summary>A <see cref="Result"/> that carries a value when it succeeded.</summary>
public sealed class Result<T> : Result
{
    private readonly T? _value;

    public T Value => IsSuccess
        ? _value!
        : throw new InvalidOperationException("Can't access the value of a failed result.");

    internal Result(T? value, bool isSuccess, string? error) : base(isSuccess, error) => _value = value;
}
