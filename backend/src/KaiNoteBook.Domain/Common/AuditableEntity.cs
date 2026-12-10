namespace KaiNoteBook.Domain.Common;

/// <summary>
/// An <see cref="Entity"/> that also tracks when it was created and last
/// changed. Not every entity needs this — e.g. append-only history rows
/// (a task run, a directory lookup) only keep a creation timestamp — so this
/// is a separate base type rather than being on <see cref="Entity"/> itself.
/// </summary>
public abstract class AuditableEntity : Entity
{
    public DateTimeOffset CreatedAt { get; protected set; }
    public DateTimeOffset UpdatedAt { get; protected set; }

    // Only constructor — same reasoning as Entity(): a derived type's `Create`
    // factory sets CreatedAt/UpdatedAt itself through the object initializer.
    protected AuditableEntity() { }

    /// <summary>Call from any method that changes mutable state, so <see cref="UpdatedAt"/> stays accurate.</summary>
    protected void Touch() => UpdatedAt = DateTimeOffset.UtcNow;
}
