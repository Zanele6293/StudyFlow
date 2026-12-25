import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2, Radio } from 'lucide-react';

interface VoiceInputButtonProps {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  idleLabel?: string;
  compact?: boolean;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  onTranscript,
  onError,
  idleLabel = 'Start Voice Input',
  compact = false,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [mode, setMode] = useState<'speech' | 'recorder'>('speech');
  const [elapsedSec, setElapsedSec] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setElapsedSec(0);
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
  };

  const stopRecording = () => {
    stopTimer();
    setIsListening(false);
    if (mode === 'speech' && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped errors
      }
      recognitionRef.current = null;
    }
    if (mode === 'recorder' && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startMediaRecorder = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: preferredMime });
        if (blob.size < 256) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || '');
              const parts = result.split(',');
              resolve(parts[1] || '');
            };
            reader.onerror = () => reject(new Error('Could not read audio clip.'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType: preferredMime }),
          });
          const data = await res.json();
          if (!res.ok) {
            onError?.(data.error || 'Transcription failed.');
            return;
          }
          if (data.transcript) {
            onTranscript(data.transcript, true);
          }
        } catch (err) {
          onError?.(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setIsTranscribing(false);
        }
      };

      setMode('recorder');
      setIsListening(true);
      startTimer();
      recorder.start();
    } catch {
      onError?.('Microphone access was denied. Please allow microphone permissions or type directly.');
    }
  };

  const handleToggle = () => {
    if (isListening) {
      stopRecording();
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
          let finalText = '';
          let interimText = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) {
              finalText += res[0].transcript;
            } else {
              interimText += res[0].transcript;
            }
          }
          if (finalText.trim()) onTranscript(finalText.trim(), true);
          else if (interimText.trim()) onTranscript(interimText.trim(), false);
        };

        recognition.onerror = (event) => {
          if (event.error === 'not-allowed') {
            stopRecording();
            onError?.('Microphone access denied. Check browser permissions to use voice input.');
          } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
            stopRecording();
            // Seamless fallback to Gemini server-side audio transcription
            void startMediaRecorder();
          }
        };

        recognition.onend = () => {
          stopTimer();
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        setMode('speech');
        setIsListening(true);
        startTimer();
        recognition.start();
        return;
      } catch {
        // Fall through to MediaRecorder
      }
    }

    void startMediaRecorder();
  };

  const formattedTime = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;

  if (isTranscribing) {
    return (
      <button
        type="button"
        disabled
        className={`inline-flex items-center gap-2 font-medium rounded-lg border border-[#E4E7EC] bg-[#F1F3F7] text-[#475569] whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Loader2 className="w-4 h-4 animate-spin" />
        Transcribing audio...
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`inline-flex items-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
      } ${
        isListening
          ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
          : 'bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] text-[#0F172A]'
      }`}
    >
      {isListening ? (
        <>
          <Square className="w-3.5 h-3.5 fill-current" />
          <span className="tabular-nums">Stop · {formattedTime}</span>
        </>
      ) : (
        <>
          {mode === 'recorder' ? <Radio className="w-4 h-4 text-[#1D4ED8]" /> : <Mic className="w-4 h-4 text-[#1D4ED8]" />}
          <span>{idleLabel}</span>
        </>
      )}
    </button>
  );
};
