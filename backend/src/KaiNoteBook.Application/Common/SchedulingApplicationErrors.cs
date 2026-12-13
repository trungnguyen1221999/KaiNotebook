namespace KaiNoteBook.Application.Common;

/// <summary>Error messages for scheduled tasks that aren't Domain invariants (a missing task, a busy one), safe to show the user.</summary>
public static class SchedulingApplicationErrors
{
    public const string TaskNotFound = "Task not found.";
    public const string RunNotFound = "Run not found.";
    public const string AlreadyRunning = "This task is already running. Wait for it to finish.";
    public const string NotebookGone = "That notebook no longer exists. Pick another one.";
    public const string DestinationInvalid = "Pick where the results go.";
    public const string NotebookDeleted = "The notebook this task writes to was deleted. Edit the task and pick another notebook.";
    public const string TimedOut = "The run took too long and was stopped.";
    public const string Stalled = "The run stopped without reporting back (it may have timed out).";
}
