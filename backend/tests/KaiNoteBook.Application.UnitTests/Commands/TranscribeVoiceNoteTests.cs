using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class TranscribeVoiceNoteTests
{
    private static readonly User Owner = TestEntitlements.GoogleUser();
    private static readonly Guid OwnerId = Owner.Id;
    private static readonly byte[] Wav = new byte[1000];

    private static Notebook NewNotebook() => Notebook.Create(OwnerId, "Plans", Template.Blank);

    private static TranscribeVoiceNoteCommandHandler Handler(Notebook notebook, FakeSpeechToText speech, FakeVoiceSessionTokens? tokens = null) =>
        new(new FakeRepository<Notebook>(notebook), speech, tokens ?? new FakeVoiceSessionTokens());

    private static TranscribeVoiceNoteCommand Request(Notebook notebook, Guid userId, string? email = null, byte[]? audio = null, string? lang = null) =>
        new(notebook.Id, userId, email, "voice-token", audio ?? Wav, lang);

    [Fact]
    public async Task Owner_gets_the_transcript()
    {
        var notebook = NewNotebook();
        var speech = new FakeSpeechToText();

        var result = await Handler(notebook, speech).Handle(Request(notebook, OwnerId, lang: "en"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("hello world", result.Value.Text);
        Assert.Equal("en", speech.LastLanguage);
    }

    [Fact]
    public async Task A_viewer_cannot_dictate_and_nothing_is_sent_to_the_provider()
    {
        var notebook = NewNotebook();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);
        var speech = new FakeSpeechToText();

        var result = await Handler(notebook, speech).Handle(Request(notebook, Guid.NewGuid(), "viewer@example.com"), CancellationToken.None);

        Assert.Equal(NotebookApplicationErrors.NoEditAccess, result.Error);
        Assert.Equal(0, speech.Calls);
    }

    [Fact]
    public async Task An_invalid_or_expired_session_is_refused_before_the_provider_is_called()
    {
        var notebook = NewNotebook();
        var speech = new FakeSpeechToText();

        var invalid = await Handler(notebook, speech, new() { Status = VoiceSessionTokenStatus.Invalid }).Handle(Request(notebook, OwnerId), CancellationToken.None);
        var expired = await Handler(notebook, speech, new() { Status = VoiceSessionTokenStatus.Expired }).Handle(Request(notebook, OwnerId), CancellationToken.None);

        Assert.Equal(VoiceNoteErrors.SessionInvalid, invalid.Error);
        Assert.Equal(VoiceNoteErrors.SessionExpired, expired.Error);
        Assert.Equal(0, speech.Calls);
    }

    [Fact]
    public async Task An_unusable_language_hint_is_dropped()
    {
        var notebook = NewNotebook();
        var speech = new FakeSpeechToText();

        await Handler(notebook, speech).Handle(Request(notebook, OwnerId, lang: "en&x=1"), CancellationToken.None);

        Assert.Null(speech.LastLanguage);
    }

    [Fact]
    public async Task Missing_oversized_or_unconfigured_requests_are_refused()
    {
        var notebook = NewNotebook();

        var empty = await Handler(notebook, new FakeSpeechToText()).Handle(Request(notebook, OwnerId, audio: new byte[10]), CancellationToken.None);
        var huge = await Handler(notebook, new FakeSpeechToText()).Handle(Request(notebook, OwnerId, audio: new byte[VoiceNoteErrors.MaxAudioBytes + 1]), CancellationToken.None);
        var off = await Handler(notebook, new FakeSpeechToText { IsConfigured = false }).Handle(Request(notebook, OwnerId), CancellationToken.None);

        Assert.Equal(VoiceNoteErrors.NoAudio, empty.Error);
        Assert.Equal(VoiceNoteErrors.AudioTooLarge, huge.Error);
        Assert.Equal(VoiceNoteErrors.NotConfigured, off.Error);
    }

    [Fact]
    public async Task Only_an_editor_can_start_a_session_and_only_when_configured()
    {
        var notebook = NewNotebook();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);
        var usage = new FakeAiUsageStore();
        StartVoiceSessionCommandHandler Start(bool configured = true) =>
            new(new FakeRepository<Notebook>(notebook), new FakeSpeechToText { IsConfigured = configured }, new FakeVoiceSessionTokens(), TestEntitlements.For(Owner, usage: usage));

        var owner = await Start().Handle(new(notebook.Id, OwnerId, null), CancellationToken.None);
        var viewer = await Start().Handle(new(notebook.Id, Guid.NewGuid(), "viewer@example.com"), CancellationToken.None);
        var off = await Start(configured: false).Handle(new(notebook.Id, OwnerId, null), CancellationToken.None);

        Assert.Equal("voice-token", owner.Value.Token);
        Assert.Equal(NotebookApplicationErrors.NoEditAccess, viewer.Error);
        Assert.Equal(VoiceNoteErrors.NotConfigured, off.Error);
        // The session used one AI use; the refused requests used none.
        Assert.Equal(1, usage.TotalUsed);
    }

    [Fact]
    public async Task A_guest_cannot_start_a_session()
    {
        var guest = User.CreateGuest();
        var notebook = Notebook.Create(guest.Id, "Plans", Template.Blank);
        var start = new StartVoiceSessionCommandHandler(new FakeRepository<Notebook>(notebook), new FakeSpeechToText(), new FakeVoiceSessionTokens(), TestEntitlements.For(guest));

        var result = await start.Handle(new(notebook.Id, guest.Id, null), CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.GoogleRequired, result.Error);
    }
}
