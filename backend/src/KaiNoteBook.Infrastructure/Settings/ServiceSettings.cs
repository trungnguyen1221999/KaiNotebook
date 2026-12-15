using System.Security.Cryptography;
using System.Text;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Settings;

/// <summary>
/// <see cref="IServiceSettings"/>: the admin's values from the database (decrypted in memory) over the configuration. The database is
/// read at start and then every 30 seconds by <see cref="ServiceSettingsHost"/>, so a change made on one instance reaches the others.
/// A secret is only ever kept encrypted at rest and is never logged.
/// </summary>
public sealed class ServiceSettings : IServiceSettings
{
    private sealed record State(IReadOnlyDictionary<string, string> Values, string Fingerprint);

    private readonly IConfiguration _configuration;
    private readonly IServiceScopeFactory _scopes;
    private readonly ISecretProtector? _protector;
    private readonly TimeProvider _clock;
    private readonly ILogger<ServiceSettings> _logger;
    private readonly SemaphoreSlim _writes = new(1, 1);

    private volatile State _state = new(new Dictionary<string, string>(), "");
    private int _version;

    public ServiceSettings(IConfiguration configuration, IServiceScopeFactory scopes, ISecretProtector? protector, TimeProvider clock, ILogger<ServiceSettings> logger)
    {
        _configuration = configuration;
        _scopes = scopes;
        _protector = protector;
        _clock = clock;
        _logger = logger;
    }

    public int Version => Volatile.Read(ref _version);

    public bool CanStoreSecrets => _protector is not null;

    public string? Get(string key)
    {
        var value = _state.Values.TryGetValue(key, out var saved) ? saved : _configuration[key];
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    public SettingSource SourceOf(string key)
    {
        if (_state.Values.ContainsKey(key)) return SettingSource.Database;
        return string.IsNullOrWhiteSpace(_configuration[key]) ? SettingSource.Unset : SettingSource.Configuration;
    }

    public async Task SetAsync(IReadOnlyList<SettingChange> changes, CancellationToken cancellationToken = default)
    {
        if (changes.Any(c => c.Secret && c.Value is not null) && _protector is null)
        {
            throw new InvalidOperationException("Secrets can't be saved without a master key.");
        }

        await _writes.WaitAsync(cancellationToken);
        try
        {
            using (var scope = _scopes.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                var keys = changes.Select(c => c.Key).ToList();
                var rows = await db.Set<ServiceSettingRow>().Where(r => keys.Contains(r.Key)).ToDictionaryAsync(r => r.Key, cancellationToken);
                var now = _clock.GetUtcNow();

                foreach (var change in changes)
                {
                    rows.TryGetValue(change.Key, out var row);
                    if (change.Value is null)
                    {
                        if (row is not null) db.Remove(row);
                        continue;
                    }

                    var stored = change.Secret ? _protector!.Protect(change.Value, change.Key) : change.Value;
                    if (row is null) db.Add(new ServiceSettingRow { Key = change.Key, Value = stored, IsSecret = change.Secret, UpdatedAt = now });
                    else
                    {
                        row.Value = stored;
                        row.IsSecret = change.Secret;
                        row.UpdatedAt = now;
                    }
                }

                await db.SaveChangesAsync(cancellationToken);
            }
        }
        finally
        {
            _writes.Release();
        }

        await ReloadAsync(cancellationToken);
    }

    public async Task ReloadAsync(CancellationToken cancellationToken = default)
    {
        List<ServiceSettingRow> rows;
        using (var scope = _scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            rows = await db.Set<ServiceSettingRow>().AsNoTracking().ToListAsync(cancellationToken);
        }

        var values = new Dictionary<string, string>();
        foreach (var row in rows)
        {
            if (!row.IsSecret)
            {
                values[row.Key] = row.Value;
                continue;
            }

            if (_protector is null)
            {
                _logger.LogWarning("Setting {Key} is saved encrypted but there is no master key, so it is ignored", row.Key);
                continue;
            }

            try
            {
                values[row.Key] = _protector.Unprotect(row.Value, row.Key);
            }
            catch (CryptographicException)
            {
                // Most likely the master key was changed. The configuration value applies instead until an admin saves the key again.
                _logger.LogError("Setting {Key} could not be decrypted with the master key, so it is ignored", row.Key);
            }
        }

        var fingerprint = Fingerprint(values);
        if (fingerprint == _state.Fingerprint) return;

        _state = new State(values, fingerprint);
        Interlocked.Increment(ref _version);
    }

    /// <summary>A hash of all the values, to tell whether anything changed since the last read without comparing them one by one.</summary>
    private static string Fingerprint(Dictionary<string, string> values)
    {
        var text = string.Join('\n', values.OrderBy(v => v.Key, StringComparer.Ordinal).Select(v => $"{v.Key}\u0001{v.Value}"));
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}

/// <summary>
/// Loads the admin's settings before the API starts taking requests (waiting a few seconds at most, so a database that is away does not
/// stop the app), and then reads them again every 30 seconds.
/// </summary>
public sealed class ServiceSettingsHost : IHostedService, IDisposable
{
    private static readonly TimeSpan Every = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan FirstLoadWaits = TimeSpan.FromSeconds(10);

    private readonly ServiceSettings _settings;
    private readonly ILogger<ServiceSettingsHost> _logger;
    private readonly CancellationTokenSource _stopping = new();
    private Task? _loop;

    public ServiceSettingsHost(ServiceSettings settings, ILogger<ServiceSettingsHost> logger)
    {
        _settings = settings;
        _logger = logger;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var wait = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            wait.CancelAfter(FirstLoadWaits);
            await _settings.ReloadAsync(wait.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // Not an error: the database is slow to answer. The configuration applies meanwhile, and the loop below reads it again.
            _logger.LogWarning("The saved service settings were not ready after {Seconds} seconds; the configuration applies until they are", FirstLoadWaits.TotalSeconds);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The configuration applies until the database answers; the loop below tries again.
            _logger.LogWarning(ex, "Could not read the saved service settings at start");
        }

        _loop = Task.Run(() => RunAsync(_stopping.Token), CancellationToken.None);
    }

    private async Task RunAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(Every);
        try
        {
            while (await timer.WaitForNextTickAsync(stopping))
            {
                try
                {
                    await _settings.ReloadAsync(stopping);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogWarning(ex, "Could not refresh the saved service settings");
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        await _stopping.CancelAsync();
        if (_loop is not null) await Task.WhenAny(_loop, Task.Delay(Timeout.Infinite, cancellationToken));
    }

    public void Dispose() => _stopping.Dispose();
}
