using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="User"/> to the `users` table.</summary>
public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("users");
        builder.HasKey(u => u.Id);
        builder.Property(u => u.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(u => u.AccountType).HasColumnName("account_type").HasConversion<string>().IsRequired();
        builder.Property(u => u.Role).HasColumnName("role").HasConversion<string>().IsRequired();
        builder.Property(u => u.Name).HasColumnName("name");

        // Google's "sub" claim is documented as at most 255 characters.
        builder.Property(u => u.GoogleId).HasColumnName("google_id").HasMaxLength(255);

        // Email has no Id of its own — stored as a single plain string column via a value converter.
        builder.Property(u => u.Email)
            .HasColumnName("email")
            .HasConversion(e => e!.Value, v => v == null ? null : Email.Create(v))
            .HasMaxLength(254);

        builder.Property(u => u.AvatarUrl).HasColumnName("avatar_url");

        // Always exactly 32 hex characters: Guid.NewGuid().ToString("N").
        builder.Property(u => u.GuestToken).HasColumnName("guest_token").HasMaxLength(32);

        builder.Property(u => u.NotifyOnShare).HasColumnName("notify_on_share").HasDefaultValue(true).IsRequired();
        builder.Property(u => u.NotifyOnTaskRun).HasColumnName("notify_on_task_run").HasDefaultValue(true).IsRequired();
        builder.Property(u => u.ComplimentaryProUntil).HasColumnName("complimentary_pro_until");
        builder.Property(u => u.AdminGrantedByHand).HasColumnName("admin_granted_by_hand").HasDefaultValue(false).IsRequired();

        builder.Property(u => u.CreatedAt).HasColumnName("created_at");
        builder.Property(u => u.UpdatedAt).HasColumnName("updated_at");

        // Nulls don't collide in a unique index (Postgres treats each NULL as distinct),
        // so these stay unique even though every column here is optional.
        builder.HasIndex(u => u.GoogleId).IsUnique();
        builder.HasIndex(u => u.Email).IsUnique();
        builder.HasIndex(u => u.GuestToken).IsUnique();
    }
}
