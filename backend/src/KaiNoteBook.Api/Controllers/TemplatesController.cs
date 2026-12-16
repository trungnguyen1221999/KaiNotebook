using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Templates;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KaiNoteBook.Api.Controllers;

/// <summary>The templates people can choose, for the notebook and page pickers (and the public landing page): admin-made ones and the ones the app started with, as long as they are offered.</summary>
[AllowAnonymous]
[ApiController]
[Route("api/templates")]
public sealed class TemplatesController : ControllerBase
{
    private readonly ISender _sender;

    public TemplatesController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>The published templates, each with the page colour and the parts the page draws.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CustomTemplateDto>>> List(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new ListTemplatesQuery(), cancellationToken));
}
