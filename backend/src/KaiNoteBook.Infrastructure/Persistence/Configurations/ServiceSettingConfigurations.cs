using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="ServiceSettingRow"/> to `service_settings`.</summary>
public sealed class ServiceSettingConfiguration : IEntityTypeConfiguration<ServiceSettingRow>
{
    public void Configure(EntityTypeBuilder<ServiceSettingRow> builder)
    {
        builder.ToTable("service_settings");
        builder.HasKey(s => s.Key);
        builder.Property(s => s.Key).HasColumnName("key").HasMaxLength(100).ValueGeneratedNever();
        // Encrypted, a value is the base64 of nonce, tag and ciphertext: longer than what was typed.
        builder.Property(s => s.Value).HasColumnName("value").HasMaxLength(1000).IsRequired();
        builder.Property(s => s.IsSecret).HasColumnName("is_secret").IsRequired();
        builder.Property(s => s.UpdatedAt).HasColumnName("updated_at").IsRequired();
    }
}

/// <summary>Maps <see cref="AuditLogRow"/> to `admin_audit_log`.</summary>
public sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLogRow>
{
    public void Configure(EntityTypeBuilder<AuditLogRow> builder)
    {
        builder.ToTable("admin_audit_log");
        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(a => a.ActorId).HasColumnName("actor_id").IsRequired();
        builder.Property(a => a.Action).HasColumnName("action").HasMaxLength(60).IsRequired();
        builder.Property(a => a.Target).HasColumnName("target").HasMaxLength(200).IsRequired();
        builder.Property(a => a.Detail).HasColumnName("detail").HasMaxLength(200);
        builder.Property(a => a.OccurredAt).HasColumnName("occurred_at").IsRequired();

        builder.HasIndex(a => new { a.Action, a.OccurredAt });
    }
}
