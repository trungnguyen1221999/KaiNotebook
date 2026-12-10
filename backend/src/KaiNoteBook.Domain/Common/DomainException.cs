namespace KaiNoteBook.Domain.Common;

/// <summary>Thrown when an operation would break a domain invariant (e.g. an invalid state transition).</summary>
public class DomainException : Exception
{
    public DomainException(string message) : base(message) { }

    public DomainException(string message, Exception innerException) : base(message, innerException) { }
}
