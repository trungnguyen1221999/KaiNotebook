namespace KaiNoteBook.Application.Common.Models;

/// <summary>An attached document's text, ready to send as context with a chat message. Nothing is stored.</summary>
public sealed record DocumentDto(Guid Id, string Name, int Pages, string Text, bool Truncated);
