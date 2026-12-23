'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderIcon, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getMicrophoneStatus, requestMicrophone, type MicrophoneStatus } from '@/lib/microphone-status';
import { getPlatform } from '@/platform';
import type { ServerStatus } from '@/types/platform';

type Level = 'ok' | 'warning' | 'problem';

const LEVELS = {
  ok: { icon: CheckCircle2, color: 'text-green-600', label: 'Ready' },
  warning: { icon: AlertTriangle, color: 'text-amber-600', label: 'Check this' },
  problem: { icon: XCircle, color: 'text-red-600', label: 'Not ready' },
};

const RELEASES_URL = 'https://github.com/ggml-org/whisper.cpp/releases';
const WHISPER_MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin';
const OLLAMA_URL = 'https://ollama.com/download';

const gigabytes = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

function StatusRow({ name, level, summary, children }: {
  name: string;
  level: Level;
  summary: string;
  /** How to fix it. */
  children?: React.ReactNode;
}) {
  const { icon: Icon, color, label } = LEVELS[level];
  return (
    <li className="flex items-start gap-3 p-4">
      <Icon className={`mt-0.5 h-5 w-5 flex-shrink-0 ${color}`} role="img" aria-label={label} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-gray-900">{name}</p>
        <p className="mt-0.5 text-gray-600">{summary}</p>
        {children && <div className="mt-2 space-y-2 text-gray-700">{children}</div>}
      </div>
    </li>
  );
}

function Command({ children }: { children: string }) {
  return (
    <code className="block overflow-x-auto whitespace-pre rounded bg-gray-100 px-3 py-2 font-mono text-xs text-gray-900">
      {children}
    </code>
  );
}

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
      {children}
    </a>
  );
}

function WhisperRows({ whisper }: { whisper: ServerStatus['whisper'] }) {
  const model = whisper.models[0] ?? 'ggml-small.bin';
  return (
    <>
      {whisper.state === 'ready' && (
        <StatusRow name="Whisper (transcription)" level="ok" summary="Running." />
      )}
      {whisper.state === 'loading' && (
        <StatusRow name="Whisper (transcription)" level="warning" summary="Starting. This can take a minute." />
      )}
      {whisper.state === 'not_running' && (
        <StatusRow name="Whisper (transcription)" level="problem" summary="Not running.">
          <p>
            Download the Windows version (x64) from the <ExternalLink href={RELEASES_URL}>Whisper releases page</ExternalLink>,
            unzip it, open a terminal in that folder and run:
          </p>
          <Command>{`.\\whisper-server.exe -m "${whisper.models_dir}\\${model}" --host 127.0.0.1 --port ${whisper.port}`}</Command>
          <p>HandMeet Web starts using Whisper in a later update.</p>
        </StatusRow>
      )}
      {whisper.models.length > 0 ? (
        <StatusRow name="Whisper model" level="ok" summary={whisper.models.join(', ')} />
      ) : (
        <StatusRow name="Whisper model" level="problem" summary="No model file found.">
          <p>
            Download <ExternalLink href={WHISPER_MODEL_URL}>ggml-small.bin</ExternalLink> (466 MB) and save it in this folder:
          </p>
          <Command>{whisper.models_dir}</Command>
        </StatusRow>
      )}
    </>
  );
}

function OllamaRows({ ollama }: { ollama: ServerStatus['ollama'] }) {
  const running = ollama.state === 'ready' || ollama.state === 'no_model';
  return (
    <>
      {running ? (
        <StatusRow name="Ollama (summaries)" level="ok" summary="Running." />
      ) : ollama.state === 'not_running' ? (
        <StatusRow name="Ollama (summaries)" level="problem" summary="Installed, but not running.">
          <p>Open Ollama from the Start menu, then check again.</p>
        </StatusRow>
      ) : (
        <StatusRow name="Ollama (summaries)" level="problem" summary="Not installed.">
          <p>Install it from <ExternalLink href={OLLAMA_URL}>ollama.com</ExternalLink>, then check again.</p>
        </StatusRow>
      )}
      {ollama.models.length > 0 ? (
        <StatusRow name="Summary model" level="ok" summary={ollama.models.join(', ')} />
      ) : (
        <StatusRow
          name="Summary model"
          level="problem"
          summary={running ? 'No model on this computer.' : 'Cannot be checked until Ollama is running.'}
        >
          <p>{running ? 'Open a terminal and run:' : 'When Ollama is running, download a model with:'}</p>
          <Command>ollama pull qwen3.5:2b</Command>
        </StatusRow>
      )}
    </>
  );
}

function DiskRow({ disk }: { disk: ServerStatus['disk'] }) {
  const free = `${gigabytes(disk.free_bytes)} free.`;
  if (disk.state === 'ready') return <StatusRow name="Disk space" level="ok" summary={free} />;
  return (
    <StatusRow name="Disk space" level={disk.state === 'full' ? 'problem' : 'warning'} summary={free}>
      <p>
        {disk.state === 'full'
          ? `Recording needs at least ${gigabytes(disk.minimum_bytes)}.`
          : `${gigabytes(disk.recommended_bytes)} is recommended before you download models.`}{' '}
        Free up space in Windows Settings &gt; System &gt; Storage. HandMeet keeps its data in:
      </p>
      <Command>{disk.data_dir}</Command>
    </StatusRow>
  );
}

function MicrophoneRow({ microphone, onRequest }: { microphone: MicrophoneStatus; onRequest: () => void }) {
  switch (microphone.state) {
    case 'ready':
      return <StatusRow name="Microphone" level="ok" summary={microphone.devices.join(', ') || 'Allowed.'} />;
    case 'needs_permission':
      return (
        <StatusRow name="Microphone" level="warning" summary="Found, but this page may not use it yet.">
          <Button variant="outline" size="sm" onClick={onRequest}>Allow microphone</Button>
        </StatusRow>
      );
    case 'blocked':
      return (
        <StatusRow name="Microphone" level="problem" summary="Blocked for this page.">
          <p>
            Click the icon to the left of the address, allow the microphone and reload. If it stays blocked, open
            Windows Settings &gt; Privacy &amp; security &gt; Microphone.
          </p>
        </StatusRow>
      );
    case 'not_found':
      return (
        <StatusRow name="Microphone" level="problem" summary="No microphone found.">
          <p>Connect one, or enable it in Windows Settings &gt; System &gt; Sound, then check again.</p>
        </StatusRow>
      );
    case 'unsupported':
      return (
        <StatusRow name="Microphone" level="problem" summary="This browser cannot use a microphone here.">
          <p>Open HandMeet in Chrome at http://localhost.</p>
        </StatusRow>
      );
  }
}

/** Shows what HandMeet Web still needs on this computer, and how to fix it. */
export function StatusSettings() {
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [microphone, setMicrophone] = useState<MicrophoneStatus | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const mountedRef = useRef(true);

  const check = useCallback(async () => {
    setIsChecking(true);
    const [serverResult, microphoneResult] = await Promise.allSettled([
      getPlatform().then((platform) => platform.system.getServerStatus()),
      getMicrophoneStatus(),
    ]);
    if (!mountedRef.current) return;
    if (serverResult.status === 'fulfilled') {
      setServer(serverResult.value);
      setServerError(null);
    } else {
      setServer(null);
      setServerError(
        serverResult.reason instanceof Error ? serverResult.reason.message : String(serverResult.reason)
      );
    }
    setMicrophone(
      microphoneResult.status === 'fulfilled' ? microphoneResult.value : { state: 'unsupported', devices: [] }
    );
    setIsChecking(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    check();
    return () => { mountedRef.current = false; };
  }, [check]);

  const handleRequestMicrophone = async () => {
    const status = await requestMicrophone();
    if (mountedRef.current) setMicrophone(status);
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-4 border-b border-gray-200 p-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Status</h3>
          <p className="text-sm text-gray-600">What HandMeet needs on this computer.</p>
        </div>
        <Button variant="outline" size="sm" onClick={check} disabled={isChecking}>
          {isChecking ? <LoaderIcon className="animate-spin" /> : <RefreshCw />}
          Check again
        </Button>
      </div>
      <ul className="divide-y divide-gray-100" aria-busy={isChecking}>
        {serverError && (
          <StatusRow name="HandMeet server" level="problem" summary={serverError}>
            <p>Open a terminal in the HandMeet server folder and run:</p>
            <Command>{'.venv\\Scripts\\python -m handmeet_server'}</Command>
          </StatusRow>
        )}
        {server && (
          <>
            <StatusRow name="HandMeet server" level="ok" summary="Running." />
            <WhisperRows whisper={server.whisper} />
            <OllamaRows ollama={server.ollama} />
          </>
        )}
        {microphone && <MicrophoneRow microphone={microphone} onRequest={handleRequestMicrophone} />}
        {server && <DiskRow disk={server.disk} />}
      </ul>
    </div>
  );
}
