using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Application.Specifications.Templates;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class PurgeDemoAccountsCommandHandler : IRequestHandler<PurgeDemoAccountsCommand, int>
{
    private readonly IRepository<User> _users;
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ISender _sender;
    private readonly DemoOptions _options;
    private readonly TimeProvider _clock;
    private readonly ILogger<PurgeDemoAccountsCommandHandler> _logger;

    public PurgeDemoAccountsCommandHandler(
        IRepository<User> users,
        IRepository<CustomTemplate> templates,
        IUnitOfWork unitOfWork,
        ISender sender,
        DemoOptions options,
        TimeProvider clock,
        ILogger<PurgeDemoAccountsCommandHandler> logger)
    {
        _users = users;
        _templates = templates;
        _unitOfWork = unitOfWork;
        _sender = sender;
        _options = options;
        _clock = clock;
        _logger = logger;
    }

    public async Task<int> Handle(PurgeDemoAccountsCommand request, CancellationToken cancellationToken)
    {
        var expired = await _users.ListAsync(new DemoAccountsBeforeSpecification(_clock.GetUtcNow() - _options.Session), cancellationToken);

        var deleted = 0;
        foreach (var user in expired)
        {
            // A demo can't offer a template, so what it made is only drafts nobody else uses.
            foreach (var template in await _templates.ListAsync(new TemplatesByCreatorSpecification(user.Id), cancellationToken))
                _templates.Remove(template);
            await _unitOfWork.SaveChangesAsync(cancellationToken);

            var result = await _sender.Send(new DeleteAccountCommand(user.Id), cancellationToken);
            if (result.IsSuccess) deleted++;
            else _logger.LogWarning("Could not delete the demo account {UserId}: {Error}", user.Id, result.Error);
        }

        return deleted;
    }
}
