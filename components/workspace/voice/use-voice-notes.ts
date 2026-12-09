"use client";

import { useEffect, useLayoutEffect, useReducer, useState } from "react";

import { VoiceSession, type VoiceOptions } from "@/components/workspace/voice/voice-session";

export type { VoiceLevel, VoiceStatus, VoiceTextOptions } from "@/components/workspace/voice/voice-session";

/**
 * Voice notes for the workspace: a `VoiceSession` (microphone, voice activity
 * detection, Fish Audio transcription) whose state re-renders the component.
 */
export function useVoiceNotes(options: VoiceOptions) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [session] = useState(() => new VoiceSession(rerender));
  useLayoutEffect(() => {
    session.configure(options);
  });

  // Leaving the notebook ends the recording and releases the microphone.
  useEffect(() => () => session.cancel(), [session]);

  return session;
}
