using KaiNoteBook.Domain.Billing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="Payment"/> to the `payments` table: the ledger revenue is worked out from, one row per provider invoice.</summary>
public sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        builder.ToTable("payments");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(p => p.SubscriptionId).HasColumnName("subscription_id").IsRequired();
        builder.Property(p => p.InvoiceId).HasColumnName("invoice_id").HasMaxLength(100).IsRequired();
        builder.Property(p => p.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(p => p.AmountValue).HasColumnName("amount").HasPrecision(19, 4).IsRequired();
        builder.Property(p => p.Currency).HasColumnName("currency").HasMaxLength(3).IsRequired();
        builder.Property(p => p.RefundedAmountValue).HasColumnName("refunded_amount").HasPrecision(19, 4).IsRequired();
        builder.Property(p => p.OccurredAt).HasColumnName("occurred_at").IsRequired();
        builder.Property(p => p.RefundedAt).HasColumnName("refunded_at");
        builder.Property(p => p.CreatedAt).HasColumnName("created_at");
        builder.Property(p => p.UpdatedAt).HasColumnName("updated_at");
        builder.Ignore(p => p.Amount);
        builder.Ignore(p => p.Refunded);

        // One line per invoice: this is what makes a notification delivered twice, or late, count only once.
        builder.HasIndex(p => p.InvoiceId).IsUnique();
        builder.HasIndex(p => p.OccurredAt);
        builder.HasIndex(p => p.RefundedAt);
    }
}
