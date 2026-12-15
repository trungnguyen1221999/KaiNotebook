using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Creates a notebook (with its first page) for <paramref name="OwnerId"/>. <paramref name="CustomTemplateId"/>, when given, is an admin-made template used instead of <paramref name="Template"/>.</summary>
public sealed record CreateNotebookCommand(
    Guid OwnerId,
    string Title,
    Template Template,
    CoverPreset? CoverPreset = null,
    string? CoverImageKey = null,
    Guid? CustomTemplateId = null) : IRequest<Result<NotebookDto>>;
