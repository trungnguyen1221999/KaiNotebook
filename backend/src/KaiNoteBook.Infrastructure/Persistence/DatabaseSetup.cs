using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>What the API does with the database around its start: optionally bring it up to date, and say whether it can be reached.</summary>
public static class DatabaseSetup
{
    /// <summary>
    /// Applies the migrations that haven't been applied, but only when <c>Database:MigrateOnStart</c> is on. It is off by default (an
    /// operator applies them on purpose); it is meant for a single-instance deployment such as the Docker setup, where nobody is there to
    /// run <c>dotnet ef</c>. Several instances starting together are safe: EF takes a database lock while it migrates.
    /// </summary>
    public static async Task ApplyMigrationsIfRequestedAsync(IServiceProvider services, IConfiguration configuration, CancellationToken cancellationToken = default)
    {
        if (!configuration.GetValue<bool>(AppSettings.Database.MigrateOnStart)) return;

        using var scope = services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Database.MigrateAsync(cancellationToken);
    }

    /// <summary>Whether the database answers, for the <c>/health</c> check of a platform or load balancer.</summary>
    public static async Task<bool> CanConnectAsync(IServiceProvider services, CancellationToken cancellationToken = default)
    {
        using var scope = services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Database.CanConnectAsync(cancellationToken);
    }
}
