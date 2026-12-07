import { useEffect, useState } from 'react';
import { CloudProvider, CloudViewport } from './components/CloudViewport';
import { ConnectPcView } from './components/ConnectPcView';
import { ControllerTesterView } from './components/ControllerTesterView';
import { HostModeView } from './components/HostModeView';
import { LibraryView } from './components/LibraryView';
import { SteamSyncModal } from './components/SteamSyncModal';
import { StreamPlayer } from './components/StreamPlayer';
import { AppRoute, TopBar } from './components/TopBar';
import {
  GameGenre,
  PairedHostRecord,
  STARTER_GAMES,
  SteamGame,
  StreamPresetId,
} from './utils/steam';

const STORAGE_GAMES_KEY = 'vortexplay.games.v1';
const STORAGE_PROFILE_KEY = 'vortexplay.profile.v1';
const STORAGE_HOSTS_KEY = 'vortexplay.hosts.v1';
const STORAGE_PRESET_KEY = 'vortexplay.preset.v1';

interface ActiveStreamState {
  game: SteamGame;
  remoteStream: MediaStream | null;
  dataChannel: RTCDataChannel | null;
  peerConnection: RTCPeerConnection | null;
}

function loadStoredGames(): SteamGame[] {
  try {
    const raw = localStorage.getItem(STORAGE_GAMES_KEY);
    if (!raw) return STARTER_GAMES;
    const parsed = JSON.parse(raw) as SteamGame[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : STARTER_GAMES;
  } catch {
    return STARTER_GAMES;
  }
}

function loadStoredHosts(): PairedHostRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_HOSTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PairedHostRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('library');
  const [games, setGames] = useState<SteamGame[]>(loadStoredGames);
  const [syncedProfileName, setSyncedProfileName] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_PROFILE_KEY);
    } catch {
      return null;
    }
  });
  const [pairedHosts, setPairedHosts] = useState<PairedHostRecord[]>(loadStoredHosts);
  const [presetId, setPresetId] = useState<StreamPresetId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PRESET_KEY) as StreamPresetId | null;
      return saved === '720p60' || saved === '1080p60' || saved === '1440p120' ? saved : '1080p60';
    } catch {
      return '1080p60';
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<GameGenre>('Todos');
  const [controllerOnly, setControllerOnly] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [activeCloudSession, setActiveCloudSession] = useState<{
    gameName: string;
    provider: CloudProvider;
  } | null>(null);
  const [activeStream, setActiveStream] = useState<ActiveStreamState | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return {
        game: STARTER_GAMES[0],
        remoteStream: null,
        dataChannel: null,
        peerConnection: null,
      };
    }
    return null;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_GAMES_KEY, JSON.stringify(games));
    } catch {
      // ignore storage quota errors
    }
  }, [games]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HOSTS_KEY, JSON.stringify(pairedHosts));
    } catch {
      // ignore
    }
  }, [pairedHosts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESET_KEY, presetId);
    } catch {
      // ignore
    }
  }, [presetId]);

  const handleImportGames = (imported: SteamGame[], profileLabel?: string) => {
    setGames((prev) => {
      const existingIds = new Set(prev.map((g) => g.appId));
      const newOnes = imported.filter((g) => !existingIds.has(g.appId));
      const updatedExisting = prev.map((g) => {
        const match = imported.find((imp) => imp.appId === g.appId);
        return match ? { ...g, playtimeMinutes: Math.max(g.playtimeMinutes, match.playtimeMinutes) } : g;
      });
      return [...newOnes, ...updatedExisting];
    });
    if (profileLabel) {
      setSyncedProfileName(profileLabel);
      try {
        localStorage.setItem(STORAGE_PROFILE_KEY, profileLabel);
      } catch {
        // ignore
      }
    }
  };

  const handleRemoveGame = (appId: number) => {
    setGames((prev) => prev.filter((g) => g.appId !== appId));
  };

  const handlePlayGame = (game: SteamGame) => {
    setActiveStream({
      game,
      remoteStream: null,
      dataChannel: null,
      peerConnection: null,
    });
  };

  const handleStartRemoteSession = (params: {
    roomCode: string;
    hostLabel: string;
    gameTitle: string;
    remoteStream: MediaStream;
    dataChannel: RTCDataChannel | null;
    peerConnection: RTCPeerConnection;
  }) => {
    const newRecord: PairedHostRecord = {
      id: `${params.hostLabel}-${params.roomCode}`,
      name: params.hostLabel,
      lastCode: params.roomCode,
      lastConnectedAt: new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      resolution: presetId,
    };

    setPairedHosts((prev) => [newRecord, ...prev.filter((h) => h.name !== params.hostLabel)].slice(0, 5));

    const matchedGame =
      games.find((g) => g.name.toLowerCase() === params.gameTitle.toLowerCase()) ?? {
        appId: 0,
        name: params.gameTitle,
        genre: 'Ação' as const,
        playtimeMinutes: 0,
        coverImage: STARTER_GAMES[0].coverImage,
        controllerSupport: 'full' as const,
        cloudSaves: true,
        lastPlayedLabel: 'Agora',
        description: `Transmitido ao vivo de ${params.hostLabel}`,
      };

    setActiveStream({
      game: matchedGame,
      remoteStream: params.remoteStream,
      dataChannel: params.dataChannel,
      peerConnection: params.peerConnection,
    });
  };

  const handleExitStream = () => {
    if (activeStream?.peerConnection) {
      activeStream.peerConnection.close();
    }
    if (activeStream?.remoteStream) {
      activeStream.remoteStream.getTracks().forEach((t) => t.stop());
    }
    setActiveStream(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F17] text-slate-100">
      <TopBar
        activeRoute={route}
        onNavigate={(nextRoute) => {
          if (activeStream) handleExitStream();
          if (activeCloudSession) setActiveCloudSession(null);
          setRoute(nextRoute);
        }}
        onOpenSync={() => setSyncModalOpen(true)}
      />

      <main className="flex-1">
        {activeStream ? (
          <StreamPlayer
            game={activeStream.game}
            remoteStream={activeStream.remoteStream}
            dataChannel={activeStream.dataChannel}
            peerConnection={activeStream.peerConnection}
            presetId={presetId}
            onChangePreset={setPresetId}
            onConnectPc={() => {
              handleExitStream();
              setRoute('connect');
            }}
            onExit={handleExitStream}
          />
        ) : activeCloudSession ? (
          <CloudViewport
            initialGameName={activeCloudSession.gameName}
            initialProvider={activeCloudSession.provider}
            onExit={() => setActiveCloudSession(null)}
          />
        ) : route === 'library' ? (
          <LibraryView
            games={games}
            syncedProfileName={syncedProfileName}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedGenre={selectedGenre}
            onSelectGenre={setSelectedGenre}
            controllerOnly={controllerOnly}
            onToggleControllerOnly={() => setControllerOnly((v) => !v)}
            onPlayGame={handlePlayGame}
            onRemoveGame={handleRemoveGame}
            onOpenConnect={() => setRoute('connect')}
            onOpenSync={() => setSyncModalOpen(true)}
          />
        ) : route === 'connect' ? (
          <ConnectPcView
            games={games}
            presetId={presetId}
            onChangePreset={setPresetId}
            pairedHosts={pairedHosts}
            onRemoveHost={(id) => setPairedHosts((prev) => prev.filter((h) => h.id !== id))}
            onStartRemoteSession={handleStartRemoteSession}
            onStartDemoPlay={(game) => handlePlayGame(game ?? games[0] ?? STARTER_GAMES[0])}
            onOpenCloudScreen={(params) => setActiveCloudSession(params)}
          />
        ) : route === 'host' ? (
          <HostModeView games={games} />
        ) : (
          <ControllerTesterView />
        )}
      </main>

      {!activeStream && !activeCloudSession && (
        <footer className="border-t border-white/8 bg-[#0B0F17] px-4 py-6 sm:px-6 lg:px-10">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <p>VortexPlay · Streaming remoto de jogos Steam direto no navegador</p>
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setRoute('connect')}
                className="hover:text-slate-300"
              >
                Conectar PC
              </button>
              <button
                type="button"
                onClick={() => setRoute('host')}
                className="hover:text-slate-300"
              >
                Transmitir do PC
              </button>
              <button
                type="button"
                onClick={() => setRoute('controls')}
                className="hover:text-slate-300"
              >
                Testar Controle
              </button>
            </div>
          </div>
        </footer>
      )}

      <SteamSyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        onImportGames={handleImportGames}
      />
    </div>
  );
}
