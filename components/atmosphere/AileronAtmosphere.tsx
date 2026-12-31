'use client';

import { useEffect, useState } from 'react';
import {
  DISCOVERY_HUBS,
  MAP_HEIGHT,
  MAP_WIDTH,
  WORLD_DOTS,
  WORLD_PATHS,
  arcPath,
  projectEquirect,
} from './WorldMapData';

export type SceneKind =
  | 'overview'
  | 'discover'
  | 'matches'
  | 'companies'
  | 'applications'
  | 'saved'
  | 'resumes'
  | 'interview'
  | 'skills'
  | 'agent'
  | 'settings';

/** Subtle warm film-grain texture data URL (pure vector SVG noise, zero network load). */
const GRAIN_SVG = `url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E")`;

export function AmbientLighting({ variant = 'warm' }: { variant?: 'warm' | 'quiet' | 'amber' | 'coral' }) {
  const glow =
    variant === 'quiet'
      ? 'radial-gradient(650px 320px at 80% 0%, rgba(228,71,71,0.06), transparent 65%)'
      : variant === 'amber'
      ? 'radial-gradient(760px 380px at 82% -6%, rgba(240,107,104,0.13), transparent 64%), radial-gradient(620px 360px at 8% 72%, rgba(158,38,45,0.09), transparent 62%)'
      : variant === 'coral'
      ? 'radial-gradient(780px 380px at 78% 4%, rgba(158,38,45,0.12), transparent 62%), radial-gradient(600px 360px at 14% 78%, rgba(133,128,131,0.10), transparent 62%)'
      : 'radial-gradient(900px 440px at 84% -8%, rgba(228,71,71,0.14), transparent 62%), radial-gradient(700px 420px at 10% 34%, rgba(133,128,131,0.08), transparent 62%), radial-gradient(580px 360px at 62% 96%, rgba(240,107,104,0.07), transparent 62%)';

  return (
    <>
      <div className="pointer-events-none absolute inset-0" style={{ background: glow }} />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.032] mix-blend-overlay"
        style={{ backgroundImage: GRAIN_SVG }}
      />
    </>
  );
}

export function AnimatedRouteLines({ className = '' }: { className?: string }) {
  const blr = DISCOVERY_HUBS[0];
  return (
    <g className={className}>
      {DISCOVERY_HUBS.slice(1, 7).map((hub, i) => {
        const d = arcPath(blr, hub, 72);
        return (
          <g key={hub.id}>
            <path
              d={d}
              fill="none"
              stroke={i % 2 === 0 ? 'rgba(228,71,71,0.28)' : 'rgba(240,107,104,0.20)'}
              strokeWidth={1.1}
              strokeDasharray="4 6"
            />
            <path
              d={d}
              fill="none"
              stroke={i % 2 === 0 ? '#E44747' : '#F06B68'}
              strokeWidth={1.4}
              strokeDasharray="28 320"
              strokeLinecap="round"
              className="aileron-route-pulse"
              style={{ animationDelay: `${i * 0.75}s` }}
            />
          </g>
        );
      })}
    </g>
  );
}

export function WorldMapBackground({
  opacity = 0.42,
  showRoutes = true,
  className = '',
}: {
  opacity?: number;
  showRoutes?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none select-none w-full h-full ${className}`}
      style={{ opacity }}
      aria-hidden="true"
    >
      {/* Delicate latitude & longitude contour lines */}
      {[96, 192, 288, 384].map((y) => (
        <line key={`h-${y}`} x1={0} y1={y} x2={MAP_WIDTH} y2={y} stroke="rgba(244,241,237,0.06)" strokeWidth={0.7} />
      ))}
      {[166, 333, 500, 666, 833].map((x) => (
        <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={MAP_HEIGHT} stroke="rgba(244,241,237,0.045)" strokeWidth={0.7} />
      ))}
      {/* Continent outlines */}
      {WORLD_PATHS.map((d, i) => (
        <path key={`p-${i}`} d={d} fill="rgba(37,36,38,0.52)" stroke="rgba(244,241,237,0.12)" strokeWidth={0.8} />
      ))}
      {/* Dotted United-Carriers-style global map */}
      {WORLD_DOTS.map((pt, i) => (
        <circle
          key={i}
          cx={pt.x}
          cy={pt.y}
          r={pt.lon > 66 && pt.lon < 90 && pt.lat > 7 && pt.lat < 35 ? 1.55 : 1.05}
          fill={pt.lon > 66 && pt.lon < 90 && pt.lat > 7 && pt.lat < 35 ? '#E44747' : '#858083'}
          fillOpacity={pt.lon > 66 && pt.lon < 90 && pt.lat > 7 && pt.lat < 35 ? 0.65 : 0.34}
        />
      ))}
      {showRoutes && <AnimatedRouteLines />}
      {DISCOVERY_HUBS.slice(0, 7).map((h) => {
        const [cx, cy] = projectEquirect(h.lon, h.lat);
        return (
          <g key={h.id}>
            <circle cx={cx} cy={cy} r={h.primary ? 7 : 4} fill={h.primary ? '#E44747' : '#F06B68'} fillOpacity={0.2} />
            <circle cx={cx} cy={cy} r={h.primary ? 2.8 : 1.8} fill={h.primary ? '#E44747' : '#F4F1ED'} />
          </g>
        );
      })}
    </svg>
  );
}

export function GlobalNetworkBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -top-6 right-[-6%] w-[112%] h-[540px] opacity-80">
        <WorldMapBackground opacity={0.5} showRoutes />
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#111112]/55 to-[#111112]" />
    </div>
  );
}

/** Master per-page atmospheric background scene renderer with subtle pointer parallax. */
export function BackgroundScene({ scene }: { scene: SceneKind }) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onVis = () => setPaused(document.hidden || Boolean(mq?.matches));
    onVis();
    document.addEventListener('visibilitychange', onVis);
    const onMove = (e: PointerEvent) => {
      if (mq?.matches || window.innerWidth < 1024) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 14;
      const ny = (e.clientY / window.innerHeight - 0.5) * 10;
      setOffset({ x: nx, y: ny });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  const parallaxStyle = {
    transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
    transition: 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
    animationPlayState: paused ? ('paused' as const) : ('running' as const),
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-[#111112]" />
      <AmbientLighting
        variant={scene === 'settings' ? 'quiet' : scene === 'saved' ? 'coral' : scene === 'skills' ? 'amber' : 'warm'}
      />

      {scene === 'overview' && (
        <>
          <div
            className="hidden sm:block absolute -top-10 right-[-8%] w-[86vw] max-w-[1180px] h-[540px] aileron-drift"
            style={parallaxStyle}
          >
            <WorldMapBackground opacity={0.44} showRoutes />
          </div>
          {/* Architectural angled wing light plane */}
          <svg className="absolute inset-0 w-full h-full opacity-35" viewBox="0 0 1440 900" preserveAspectRatio="none">
            <path d="M-80,680 Q460,520 1520,210" fill="none" stroke="rgba(228,71,71,0.22)" strokeWidth="1.2" />
            <path d="M-80,715 Q480,555 1520,245" fill="none" stroke="rgba(240,107,104,0.12)" strokeWidth="0.9" />
            <circle cx="1180" cy="180" r="240" fill="none" stroke="rgba(244,241,237,0.05)" strokeWidth="0.8" />
            <circle cx="1180" cy="180" r="340" fill="none" stroke="rgba(244,241,237,0.035)" strokeWidth="0.7" strokeDasharray="4 8" />
          </svg>
          <div className="absolute inset-0 bg-gradient-to-t from-[#111112] via-[#111112]/25 to-transparent" />
        </>
      )}

      {scene === 'discover' && <GlobalNetworkBackground />}

      {scene === 'companies' && (
        <>
          <div className="hidden sm:block absolute top-12 left-[-4%] w-[108%] h-[500px] opacity-65" style={parallaxStyle}>
            <WorldMapBackground opacity={0.38} showRoutes={false} />
          </div>
          <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 1440 900" preserveAspectRatio="none">
            {[240, 480, 720, 960, 1200].map((x) => (
              <line key={x} x1={x} y1={0} x2={x} y2={900} stroke="rgba(244,241,237,0.08)" strokeWidth="0.7" />
            ))}
          </svg>
        </>
      )}

      {scene === 'matches' && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={parallaxStyle}>
          {[
            [180, 220, 560, 150], [560, 150, 960, 290], [960, 290, 1280, 180],
            [240, 560, 640, 440], [640, 440, 1080, 580], [560, 150, 640, 440],
            [960, 290, 1080, 580],
          ].map(([x1, y1, x2, y2], i) => (
            <g key={i}>
              <path
                d={`M${x1},${y1} Q${(x1 + x2) / 2},${(y1 + y2) / 2 - 42} ${x2},${y2}`}
                fill="none"
                stroke={i % 2 === 0 ? 'rgba(228,71,71,0.22)' : 'rgba(133,128,131,0.20)'}
                strokeWidth="1"
              />
              <circle cx={x1} cy={y1} r="3.5" fill={i % 2 === 0 ? '#E44747' : '#F06B68'} fillOpacity="0.55" />
            </g>
          ))}
        </svg>
      )}

      {scene === 'applications' && (
        <svg className="absolute inset-0 w-full h-full opacity-55" viewBox="0 0 1440 900" preserveAspectRatio="none">
          {[180, 320, 460, 600].map((y, idx) => (
            <g key={y}>
              <path
                d={`M0,${y} C360,${y - 26} 720,${y + 28} 1440,${y - 12}`}
                fill="none"
                stroke={idx % 2 === 0 ? 'rgba(228,71,71,0.16)' : 'rgba(240,107,104,0.11)'}
                strokeWidth="1.1"
              />
              <path
                d={`M0,${y} C360,${y - 26} 720,${y + 28} 1440,${y - 12}`}
                fill="none"
                stroke="#E44747"
                strokeWidth="1.6"
                strokeDasharray="36 620"
                className="aileron-route-pulse"
                style={{ animationDelay: `${idx * 1.1}s` }}
              />
            </g>
          ))}
        </svg>
      )}

      {scene === 'saved' && (
        <svg className="absolute inset-0 w-full h-full opacity-40" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={parallaxStyle}>
          {/* Subtle architectural bookmark & heart geometric motif */}
          <path d="M1060 110h170v320l-85-62-85 62z" fill="none" stroke="rgba(158,38,45,0.22)" strokeWidth="1.4" />
          <path d="M1086 136h170v320l-85-62-85 62z" fill="rgba(37,36,38,0.35)" stroke="rgba(228,71,71,0.16)" strokeWidth="1" />
          <path
            d="M1145 250c-12-16-36-10-36 10 0 18 22 31 36 43 14-12 36-25 36-43 0-20-24-26-36-10z"
            fill="rgba(158,38,45,0.10)"
            stroke="rgba(158,38,45,0.30)"
            strokeWidth="1.2"
          />
          <line x1="0" y1="680" x2="1440" y2="520" stroke="rgba(240,107,104,0.10)" strokeWidth="1" />
        </svg>
      )}

      {scene === 'resumes' && (
        <svg className="absolute inset-0 w-full h-full opacity-45" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={parallaxStyle}>
          {/* Stacked architectural drafting sheets */}
          <rect x="980" y="130" width="280" height="370" rx="14" transform="rotate(-6 1120 315)" fill="rgba(37,36,38,0.38)" stroke="rgba(244,241,237,0.09)" />
          <rect x="1030" y="150" width="280" height="370" rx="14" transform="rotate(3 1170 335)" fill="rgba(25,25,27,0.55)" stroke="rgba(228,71,71,0.16)" />
          {[220, 260, 300, 340, 380, 420].map((y) => (
            <line key={y} x1="1075" y1={y} x2="1255" y2={y} stroke="rgba(244,241,237,0.08)" strokeWidth="1" />
          ))}
          <rect x="0" y="0" width="1440" height="900" fill="url(#draftGrid)" opacity="0.25" />
          <defs>
            <pattern id="draftGrid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M36 0H0V36" fill="none" stroke="rgba(244,241,237,0.07)" strokeWidth="0.6" />
            </pattern>
          </defs>
        </svg>
      )}

      {scene === 'interview' && (
        <svg className="absolute inset-0 w-full h-full opacity-48" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          {/* Cinematic acoustic wave & concentric focus rings */}
          {[140, 240, 340, 460].map((r, i) => (
            <circle key={r} cx="720" cy="360" r={r} fill="none" stroke={i % 2 === 0 ? 'rgba(240,107,104,0.14)' : 'rgba(133,128,131,0.11)'} strokeWidth="0.9" />
          ))}
          <path d="M0,450 Q180,380 360,450 T720,450 T1080,450 T1440,450" fill="none" stroke="rgba(228,71,71,0.22)" strokeWidth="1.2" />
          <path d="M0,475 Q180,535 360,475 T720,475 T1080,475 T1440,475" fill="none" stroke="rgba(240,107,104,0.14)" strokeWidth="1" />
        </svg>
      )}

      {scene === 'skills' && (
        <svg className="absolute inset-0 w-full h-full opacity-55" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={parallaxStyle}>
          {/* Skill constellation graph */}
          {[
            [180, 180], [420, 120], [740, 210], [1080, 140], [1280, 320],
            [300, 440], [640, 460], [980, 420], [1220, 620], [480, 680],
          ].map(([x, y], idx, arr) => (
            <g key={idx}>
              {idx < arr.length - 1 && (
                <line
                  x1={x}
                  y1={y}
                  x2={arr[idx + 1][0]}
                  y2={arr[idx + 1][1]}
                  stroke="rgba(240,107,104,0.16)"
                  strokeWidth="0.9"
                />
              )}
              <circle cx={x} cy={y} r={idx % 3 === 0 ? 5.5 : 3} fill={idx % 2 === 0 ? '#E44747' : '#F06B68'} fillOpacity="0.45" />
            </g>
          ))}
        </svg>
      )}

      {scene === 'agent' && (
        <svg className="absolute inset-0 w-full h-full opacity-45" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <circle cx="960" cy="400" r="190" fill="none" stroke="rgba(228,71,71,0.18)" strokeWidth="1" strokeDasharray="6 10" />
          <circle cx="960" cy="400" r="280" fill="none" stroke="rgba(240,107,104,0.10)" strokeWidth="0.8" />
          <circle cx="960" cy="400" r="380" fill="none" stroke="rgba(133,128,131,0.08)" strokeWidth="0.7" />
          <line x1="960" y1="80" x2="960" y2="720" stroke="rgba(244,241,237,0.05)" strokeWidth="0.7" />
          <line x1="640" y1="400" x2="1280" y2="400" stroke="rgba(244,241,237,0.05)" strokeWidth="0.7" />
        </svg>
      )}

      {scene === 'settings' && (
        <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 1440 900" preserveAspectRatio="none">
          <line x1="0" y1="160" x2="1440" y2="160" stroke="rgba(244,241,237,0.08)" strokeWidth="0.7" />
          <line x1="0" y1="520" x2="1440" y2="520" stroke="rgba(228,71,71,0.10)" strokeWidth="0.7" />
        </svg>
      )}
    </div>
  );
}
