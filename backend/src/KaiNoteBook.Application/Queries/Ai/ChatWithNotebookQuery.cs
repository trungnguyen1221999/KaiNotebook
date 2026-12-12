using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Ai;

/// <summary>One turn of the chat. A user turn may carry what the user picked on the page: its text and images of it.</summary>
public sealed record ChatTurn(bool FromUser, string Content, string? SelectionText, IReadOnlyList<string> Images);

/// <summary>
/// Continues a chat about a page of a notebook the caller can open, streaming the reply as it is written.
/// <paramref name="Mode"/> is "chat" (answer in text) or "write" (change the page). The page's content is read
/// from the notebook itself, not taken from the caller.
/// </summary>
public sealed record ChatWithNotebookQuery(
    Guid NotebookId,
    Guid PageId,
    Guid RequestingUserId,
    string? RequestingUserEmail,
    string Mode,
    IReadOnlyList<ChatTurn> Turns,
    IReadOnlyList<AttachedDocument> Documents) : IStreamRequest<AgentEvent>;
