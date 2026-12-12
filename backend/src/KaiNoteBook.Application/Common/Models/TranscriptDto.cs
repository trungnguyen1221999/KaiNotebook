namespace KaiNoteBook.Application.Common.Models;

/// <summary>The text of a transcribed phrase; empty when nothing intelligible was said.</summary>
public sealed record TranscriptDto(string Text);

/// <summary>A started voice-note recording: the token to send with every phrase, and when it stops being accepted.</summary>
public sealed record VoiceSessionDto(string Token, DateTimeOffset ExpiresAt);
