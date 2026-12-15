using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="Subscription"/> to the `subscriptions` table: at most one row per user.</summary>
public sealed class SubscriptionConfiguration : IEntityTypeConfiguration<Subscription>
{
    public void Configure(EntityTypeBuilder<Subscription> builder)
    {
        builder.ToTable("subscriptions");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(s => s.UserId).HasColumnName("user_id").IsRequired();
        builder.Property(s => s.CustomerId).HasColumnName("customer_id").HasMaxLength(100).IsRequired();
        builder.Property(s => s.ProviderSubscriptionId).HasColumnName("provider_subscription_id").HasMaxLength(100);
        builder.Property(s => s.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(s => s.CurrentPeriodEnd).HasColumnName("current_period_end");
        builder.Property(s => s.CancelAtPeriodEnd).HasColumnName("cancel_at_period_end").IsRequired();
        builder.Property(s => s.LastEventAt).HasColumnName("last_event_at");

        // What the provider charges, as separate columns; Subscription.Price puts them together.
        builder.Property(s => s.PriceAmount).HasColumnName("price_amount").HasPrecision(19, 4);
        builder.Property(s => s.PriceCurrency).HasColumnName("price_currency").HasMaxLength(3);
        builder.Property(s => s.PriceInterval).HasColumnName("price_interval").HasConversion<string>().HasMaxLength(8);
        builder.Property(s => s.PriceIntervalCount).HasColumnName("price_interval_count");
        builder.Property(s => s.PriceQuantity).HasColumnName("price_quantity");
        builder.Ignore(s => s.Price);

        builder.Property(s => s.CreatedAt).HasColumnName("created_at");
        builder.Property(s => s.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(s => s.UserId).IsUnique();
        // The provider names a customer in every notification; that is how one is matched to a user.
        builder.HasIndex(s => s.CustomerId).IsUnique();

        // The payment ledger belongs to the subscription (deleted with it) and is read and written through Subscription.Payments.
        builder.HasMany(s => s.Payments)
            .WithOne()
            .HasForeignKey(p => p.SubscriptionId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(s => s.Payments).UsePropertyAccessMode(PropertyAccessMode.Field);

        // A subscription goes with the account when it is deleted (the delete-account use case ends it with the provider first).
        builder.HasOne<User>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
