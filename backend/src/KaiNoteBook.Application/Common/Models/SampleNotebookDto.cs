using KaiNoteBook.Application.Common;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>A sample notebook: the notebook, the caller's role on it (always view), and the name of the drawing shown as its cover.</summary>
public sealed record SampleNotebookDto(NotebookDto Notebook, NotebookRole Role, string Art);
