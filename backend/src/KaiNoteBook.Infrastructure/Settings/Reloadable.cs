using System.Reflection;
using System.Runtime.ExceptionServices;

namespace KaiNoteBook.Infrastructure.Settings;

/// <summary>
/// A value built from the current settings and built again when they change. Thread safe: callers all get the same instance until
/// <paramref name="version"/> goes up, and then one of them makes the new one.
/// </summary>
public sealed class ReloadableValue<T>
{
    private readonly Func<T> _factory;
    private readonly Func<int> _version;
    private readonly object _gate = new();
    private T? _value;
    private int _builtAt = -1;

    public ReloadableValue(Func<T> factory, Func<int> version)
    {
        _factory = factory;
        _version = version;
    }

    public T Value
    {
        get
        {
            var version = _version();
            lock (_gate)
            {
                if (_builtAt != version || _value is null)
                {
                    // Read the version first: if it moves while the value is being built, the next call builds it again.
                    _value = _factory();
                    _builtAt = version;
                }

                return _value;
            }
        }
    }
}

/// <summary>
/// Stands in for a service interface and passes every call to a current instance, made from the latest settings. A class that holds the
/// service for the life of the app (a singleton) therefore keeps working after an admin changes a key, with no restart.
/// </summary>
public class ReloadableProxy<T> : DispatchProxy where T : class
{
    private ReloadableValue<T>? _current;

    /// <summary>The proxy. <paramref name="factory"/> makes an instance from the settings as they are now; <paramref name="version"/> says when they have changed.</summary>
    public static T Wrap(Func<T> factory, Func<int> version)
    {
        var proxy = Create<T, ReloadableProxy<T>>();
        ((ReloadableProxy<T>)(object)proxy)._current = new ReloadableValue<T>(factory, version);
        return proxy;
    }

    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
    {
        var target = _current!.Value;
        try
        {
            return targetMethod!.Invoke(target, args);
        }
        catch (TargetInvocationException ex) when (ex.InnerException is not null)
        {
            // The caller should see what the service threw, not a reflection wrapper.
            ExceptionDispatchInfo.Capture(ex.InnerException).Throw();
            throw;
        }
    }
}
