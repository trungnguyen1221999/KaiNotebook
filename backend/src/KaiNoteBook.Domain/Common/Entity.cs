namespace KaiNoteBook.Domain.Common;

/// <summary>
/// Base type for anything with an identity that persists across changes
/// (as opposed to a <c>ValueObject</c>, which is defined entirely by its
/// values and has no id).
/// </summary>
public abstract class Entity
{
    public Guid Id { get; protected set; }

    // The only constructor: EF Core materializes entities through this, and every
    // `Create` factory in a derived type builds through it too, via an object
    // initializer (e.g. `new Notebook { Id = Guid.NewGuid(), ... }`), so there's
    // no second "real" constructor duplicating what `Create` already validates.
    protected Entity() { }

    public override bool Equals(object? obj) =>
        obj is Entity other && other.GetType() == GetType() && other.Id == Id;

    public override int GetHashCode() => HashCode.Combine(GetType(), Id);

    public static bool operator ==(Entity? left, Entity? right) => Equals(left, right);
    public static bool operator !=(Entity? left, Entity? right) => !Equals(left, right);
}
