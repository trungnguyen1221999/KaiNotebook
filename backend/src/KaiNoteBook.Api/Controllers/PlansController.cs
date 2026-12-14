using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Billing;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KaiNoteBook.Api.Controllers;

/// <summary>The plans' limits and price, public so the landing page can show what the backend really enforces.</summary>
[ApiController]
[Route("api/plans")]
public sealed class PlansController : ControllerBase
{
    private readonly ISender _sender;

    public PlansController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<PlansDto>> GetPlans(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetPlansQuery(), cancellationToken));
}
