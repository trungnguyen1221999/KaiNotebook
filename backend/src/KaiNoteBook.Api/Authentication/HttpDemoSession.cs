using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Api.Authentication;

/// <summary>Reads whether the current request is the admin demo's account from the signed token's role.</summary>
public sealed class HttpDemoSession : IDemoSession
{
    private readonly IHttpContextAccessor _accessor;

    public HttpDemoSession(IHttpContextAccessor accessor)
    {
        _accessor = accessor;
    }

    public bool IsDemo => _accessor.HttpContext?.User.IsDemo() == true;
}
