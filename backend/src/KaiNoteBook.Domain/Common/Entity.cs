namespace KaiNoteBook.Domain.Common;

/// <summary>
/// Base type for anything with an identity that persists across changes
/// (as opposed to a <c>ValueObject</c>, which is defined entirely by its
/// values and has no id).
/// </summary>
public abstract class Entity
{
    private readonly List<IDomainEvent> _domainEvents = [];

    public Guid Id { get; protected set; }

    /// <summary>Events raised by this entity since it was loaded, not yet dispatched.</summary>
    public IReadOnlyCollection<IDomainEvent> DomainEvents => _domainEvents.AsReadOnly();

    // The only constructor: EF Core materializes entities through this, and every
    // `Create` factory in a derived type builds through it too, via an object
    // initializer (e.g. `new Notebook { Id = Guid.NewGuid(), ... }`), so there's
    // no second "real" constructor duplicating what `Create` already validates.
    protected Entity() { }

    /// <summary>Call from a method that changes state in a way other parts of the system should react to.</summary>
    protected void AddDomainEvent(IDomainEvent domainEvent) => _domainEvents.Add(domainEvent);

    /// <summary>Called by Infrastructure once the events have been dispatched.</summary>
    public void ClearDomainEvents() => _domainEvents.Clear();

    public override bool Equals(object? obj) =>
        obj is Entity other && other.GetType() == GetType() && other.Id == Id;

    public override int GetHashCode() => HashCode.Combine(GetType(), Id);

    public static bool operator ==(Entity? left, Entity? right) => Equals(left, right);
    public static bool operator !=(Entity? left, Entity? right) => !Equals(left, right);
}
