using System.Diagnostics;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http.Extensions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace KaiNoteBook.Api.ErrorHandling;

/// <summary>
/// The one place that answers an exception nobody caught, as an RFC 9457 <c>application/problem+json</c> response.
/// <c>detail</c> is a message safe to show the user; the exception itself (message, stack trace) only goes to the log,
/// under the same <c>reference</c> the response carries, so a user's report can be matched to the log line.
/// Expected failures (a plan limit, no access, bad input) are not exceptions; controllers answer those from a <c>Result</c>.
/// </summary>
public sealed class GlobalExceptionHandler : IExceptionHandler
{
    public const string ServerErrorDetail = "Something went wrong. Please try again.";
    public const string UnavailableDetail = "A service we depend on is not responding. Please try again in a moment.";
    public const string UnreadableRequestDetail = "The request couldn't be read.";
    public const string TooLargeDetail = "The request is too large.";

    private readonly IProblemDetailsService _problems;
    private readonly ILogger<GlobalExceptionHandler> _logger;

    public GlobalExceptionHandler(IProblemDetailsService problems, ILogger<GlobalExceptionHandler> logger)
    {
        _problems = problems;
        _logger = logger;
    }

    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        // The caller hung up (closed the tab, stopped a stream): nobody is waiting for an answer, and it is not an error.
        if (exception is OperationCanceledException && httpContext.RequestAborted.IsCancellationRequested) return true;

        var (status, detail) = Classify(exception);
        var reference = (Activity.Current?.TraceId.ToString() ?? Guid.NewGuid().ToString("N"))[..8];

        if (status >= StatusCodes.Status500InternalServerError)
        {
            _logger.LogError(exception, "Unhandled exception {Reference} on {Method} {Path}", reference, httpContext.Request.Method, httpContext.Request.Path);
            detail = $"{detail} (Reference: {reference})";
        }
        else
        {
            _logger.LogWarning("Request {Reference} on {Method} {Path} was refused: {ExceptionType}", reference, httpContext.Request.Method, httpContext.Request.Path, exception.GetType().Name);
        }

        httpContext.Response.StatusCode = status;
        var problem = new ProblemDetails { Status = status, Title = ReasonPhrases.GetReasonPhrase(status), Detail = detail };
        problem.Extensions["reference"] = reference;

        return await _problems.TryWriteAsync(new ProblemDetailsContext { HttpContext = httpContext, ProblemDetails = problem, Exception = exception });
    }

    /// <summary>The status and the user-safe message for an exception: 4xx when the request itself was bad, 503 when something we call is down, else 500.</summary>
    internal static (int Status, string Detail) Classify(Exception exception)
    {
        if (exception is BadHttpRequestException bad)
        {
            return bad.StatusCode == StatusCodes.Status413PayloadTooLarge
                ? (bad.StatusCode, TooLargeDetail)
                : (bad.StatusCode, UnreadableRequestDetail);
        }

        if (exception is JsonException) return (StatusCodes.Status400BadRequest, UnreadableRequestDetail);

        // A database or provider that timed out or refused the connection is wrapped by several layers; look through them.
        for (var e = exception; e is not null; e = e.InnerException)
        {
            if (e is TimeoutException or SocketException or HttpRequestException) return (StatusCodes.Status503ServiceUnavailable, UnavailableDetail);
        }

        return (StatusCodes.Status500InternalServerError, ServerErrorDetail);
    }
}
