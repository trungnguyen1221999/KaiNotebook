using KaiNoteBook.Application.Common;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>A notebook plus the requesting user's role on it (owner/edit/view).</summary>
public sealed record NotebookWithRoleDto(NotebookDto Notebook, NotebookRole Role);
