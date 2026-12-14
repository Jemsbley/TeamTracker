import { useMemo } from 'react';
import MapIcon from './MapIcon';
import WriteButton, { WRITE_TOOLTIP } from './WriteButton';
import { sortSeriesGames, useStore, canEditSeries } from '../store';
import type { Game, MatchVideo, Series } from '../types';
import { uid } from '../utils/uid';
import { safeHref } from '../utils/url';
import { toast } from '../toastStore';

type Props = {
  series: Series;
};

export default function MatchVideosSection({ series }: Props) {
  // Filtered outside the selector so unrelated store updates don't re-render.
  const allGames = useStore((s) => s.games);
  const games = useMemo(
    () => allGames.filter((g) => g.seriesId === series.id),
    [allGames, series.id]
  );
  const updateSeries = useStore((s) => s.updateSeries);
  const canEdit = useStore((s) => canEditSeries(s, series.id));

  const videos = series.videos ?? [];
  const sortedGames = sortSeriesGames(games);

  const setVideos = (next: MatchVideo[]) => {
    if (!canEdit) return;
    updateSeries(series.id, { videos: next });
  };

  const addVideo = () => {
    const v: MatchVideo = {
      id: uid(),
      name: '',
      url: '',
      gameIds: [],
    };
    setVideos([...videos, v]);
  };

  const updateVideo = (id: string, patch: Partial<MatchVideo>) => {
    setVideos(videos.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  };

  const removeVideo = (id: string) => {
    setVideos(videos.filter((v) => v.id !== id));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Match videos</h3>
        <WriteButton canEdit={canEdit} type="button" className="btn-primary" onClick={addVideo}>
          + Add video
        </WriteButton>
      </div>
      {videos.length === 0 && (
        <div className="card text-center text-valorant-muted text-sm">
          No videos yet. Attach links to recordings of the match.
        </div>
      )}
      {videos.map((v) => (
        <VideoCard
          key={v.id}
          video={v}
          games={sortedGames}
          canEdit={canEdit}
          onUpdate={(patch) => updateVideo(v.id, patch)}
          onRemove={() => {
            const before = videos;
            removeVideo(v.id);
            toast({
              message: 'Video link deleted',
              action: { label: 'Undo', onClick: () => updateSeries(series.id, { videos: before }) },
            });
          }}
        />
      ))}
    </div>
  );
}

function VideoCard({
  video,
  games,
  canEdit,
  onUpdate,
  onRemove,
}: {
  video: MatchVideo;
  games: Game[];
  canEdit: boolean;
  onUpdate: (patch: Partial<MatchVideo>) => void;
  onRemove: () => void;
}) {
  const toggleMap = (gameId: string) => {
    if (video.gameIds.includes(gameId)) {
      onUpdate({ gameIds: video.gameIds.filter((id) => id !== gameId) });
    } else {
      onUpdate({ gameIds: [...video.gameIds, gameId] });
    }
  };

  return (
    <div className="card">
      <fieldset
        disabled={!canEdit}
        title={!canEdit ? WRITE_TOOLTIP : undefined}
        className="space-y-3 min-w-0 border-0 p-0 m-0 disabled:opacity-60"
      >
      <div className="flex items-end gap-2 flex-wrap">
        <div className="flex-1 min-w-[160px]">
          <label className="label">Name</label>
          <input
            className="input"
            value={video.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder="e.g. Map 1 — Ascent (Twitch)"
          />
        </div>
        <div className="flex-[2] min-w-[260px]">
          <label className="label">Link</label>
          <input
            className="input"
            type="url"
            value={video.url}
            onChange={(e) => onUpdate({ url: e.target.value })}
            placeholder="https://..."
          />
        </div>
        <button type="button" className="btn-danger" onClick={onRemove}>
          Delete
        </button>
      </div>
      {video.url && (
        <a
          href={safeHref(video.url)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-valorant-red hover:underline inline-block break-all"
        >
          {video.name ? `${video.name} — ` : ''}
          {video.url} ↗
        </a>
      )}

      <div>
        <label className="label">Maps covered</label>
        {games.length === 0 ? (
          <p className="text-xs text-valorant-muted">
            No maps in this series yet — add maps first to tag them.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {games.map((g, i) => {
              const selected = video.gameIds.includes(g.id);
              return (
                <label
                  key={g.id}
                  className={`flex items-center gap-2 px-2 py-1 rounded border cursor-pointer transition-colors ${
                    selected
                      ? 'border-valorant-red bg-valorant-red/10'
                      : 'border-white/10 hover:bg-white/5'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleMap(g.id)}
                    className="accent-valorant-red"
                  />
                  <MapIcon map={g.map} width={36} height={20} />
                  <span className="text-sm">
                    <span className="text-valorant-muted">
                      Map {g.order ?? i + 1} ·{' '}
                    </span>
                    {g.map}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
      </fieldset>
    </div>
  );
}
