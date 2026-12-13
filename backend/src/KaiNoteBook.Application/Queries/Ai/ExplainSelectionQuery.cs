using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Queries.Ai;

/// <summary>A file the user selected, already cut to a readable length.</summary>
public sealed record ExplainDocument(string Name, string Text);

/// <summary>
/// Explains what a person selected on a notebook page in a sentence or two, for a quick note stuck next to it.
/// <paramref name="Images"/> are data URLs of what can't be read as text: handwriting, drawings, diagrams.
/// </summary>
public sealed record ExplainSelectionQuery(Guid RequestingUserId, string SelectionText, IReadOnlyList<string> Images, IReadOnlyList<ExplainDocument> Documents)
    : IRequest<Result<ExplainDto>>;
