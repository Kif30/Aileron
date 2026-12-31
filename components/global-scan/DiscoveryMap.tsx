'use client';

import { motion } from 'framer-motion';
import {
  DISCOVERY_HUBS,
  MAP_HEIGHT,
  MAP_WIDTH,
  WORLD_DOTS,
  WORLD_PATHS,
  arcPath,
  projectEquirect,
} from '@/components/atmosphere/WorldMapData';

/**
 * Sophisticated flat dotted world-map projection for Aileron Global Intelligence Scan.
 * Completely replaces the old rotating Earth sphere.
 */
export default function DiscoveryMap({
  scanning = false,
  completed = false,
  liveCompanies = [],
  compact = false,
}: {
  scanning?: boolean;
  completed?: boolean;
  liveCompanies?: string[];
  compact?: boolean;
}) {
  const origin = DISCOVERY_HUBS[0];
  const targets = DISCOVERY_HUBS.slice(1);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-[#F4F1ED]/12 bg-[#1D1724] ${compact ? 'p-3' : 'p-4 sm:p-5'}`}>
      {/* Subtle warm editorial corner ticks */}
      <div className="flex items-center justify-between text-[10px] font-mono-label tracking-[0.18em] text-[#B9B2AF] mb-2">
        <span className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 rounded-full ${completed ? 'bg-[#F06B68]' : scanning ? 'bg-[#E44747] animate-pulse' : 'bg-[#858083]'}`} />
          {completed ? 'NETWORK SETTLED' : scanning ? 'SWEEP IN PROGRESS' : 'EQUIRECTANGULAR RADAR'}
        </span>
        <span className="text-[#858083] hidden sm:inline">BENGALURU · EMEA · NORTH AMERICA · APAC</span>
      </div>

      <div className="relative aspect-[1000/460] w-full overflow-hidden rounded-xl bg-[#111112]/90">
        {/* Warm amber/coral longitudinal scan sweep band */}
        {scanning && !completed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-1/4 z-10 aileron-sweep"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(228,71,71,0.16) 52%, rgba(240,107,104,0.22) 82%, transparent 100%)',
            }}
          />
        )}

        <motion.svg
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          className="w-full h-full block"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.55 }}
          role="img"
          aria-label="Aileron dotted global world map showing regional discovery corridors"
        >
          {/* Fine graticule & Tropic lines */}
          {[80, 160, 240, 320, 400].map((y) => (
            <line
              key={`lat-${y}`}
              x1={0}
              y1={y}
              x2={MAP_WIDTH}
              y2={y}
              stroke="rgba(244,241,237,0.055)"
              strokeWidth={y === 240 ? 1 : 0.6}
              strokeDasharray={y === 240 ? '4 5' : undefined}
            />
          ))}
          {[125, 250, 375, 500, 625, 750, 875].map((x) => (
            <line key={`lon-${x}`} x1={x} y1={0} x2={x} y2={MAP_HEIGHT} stroke="rgba(244,241,237,0.045)" strokeWidth={0.6} />
          ))}

          {/* Finely outlined continent silhouettes */}
          {WORLD_PATHS.map((d, i) => (
            <path
              key={`c-${i}`}
              d={d}
              fill="rgba(37,36,38,0.58)"
              stroke={completed ? 'rgba(240,107,104,0.24)' : 'rgba(244,241,237,0.14)'}
              strokeWidth={0.8}
            />
          ))}

          {/* Dotted world map matrix */}
          {WORLD_DOTS.map((pt, i) => {
            const isIndia = pt.lon > 67 && pt.lon < 90 && pt.lat > 7 && pt.lat < 35;
            return (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={isIndia ? 1.8 : 1.1}
                fill={isIndia ? '#E44747' : completed ? '#F06B68' : '#858083'}
                fillOpacity={isIndia ? 0.92 : completed ? 0.42 : 0.34}
              />
            );
          })}

          {/* Geographic connection arcs from Bengaluru */}
          {targets.map((hub, i) => {
            const d = arcPath(origin, hub, 68);
            return (
              <g key={hub.id}>
                <motion.path
                  d={d}
                  fill="none"
                  stroke={completed ? 'rgba(240,107,104,0.45)' : 'rgba(228,71,71,0.34)'}
                  strokeWidth={completed ? 1.2 : 1.0}
                  initial={{ pathLength: 0, opacity: 0.2 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 1.0, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
                />
                {scanning && !completed && (
                  <path
                    d={d}
                    fill="none"
                    stroke={i % 2 === 0 ? '#E44747' : '#F06B68'}
                    strokeWidth={1.8}
                    strokeDasharray="24 300"
                    strokeLinecap="round"
                    className="aileron-route-pulse"
                    style={{ animationDelay: `${i * 0.45}s`, animationDuration: '4.2s' }}
                  />
                )}
              </g>
            );
          })}

          {/* Hub beacons */}
          {DISCOVERY_HUBS.map((h) => {
            const [cx, cy] = projectEquirect(h.lon, h.lat);
            const showLabel = !compact || h.primary || ['lon', 'sfo', 'sgp', 'nyc'].includes(h.id);
            return (
              <g key={h.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={h.primary ? 11 : 6}
                  fill={h.primary ? '#E44747' : '#F06B68'}
                  fillOpacity={0.14}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={h.primary ? 3.8 : 2.3}
                  fill={h.primary ? '#E44747' : '#F4F1ED'}
                />
                {showLabel && (
                  <text
                    x={h.id === 'ber' ? cx + 8 : cx + 7}
                    y={h.id === 'lon' ? cy - 7 : h.primary ? cy + 14 : cy + 3}
                    fontSize={h.primary ? 10 : 8.5}
                    fontWeight={h.primary ? 700 : 500}
                    fontFamily="Inter, system-ui, sans-serif"
                    fill={h.primary ? '#F4F1ED' : '#B9B2AF'}
                  >
                    {h.name}
                  </text>
                )}
              </g>
            );
          })}
        </motion.svg>
      </div>

      {/* Real tracked company corridor caption */}
      {liveCompanies.length > 0 && (
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[10.5px] text-[#B9B2AF]">
          <span className="truncate">
            Active boards: <span className="text-[#F4F1ED]">{liveCompanies.slice(0, 6).join(' · ')}</span>
          </span>
          <span className="font-mono-label text-[9.5px] text-[#F06B68] shrink-0">
            {liveCompanies.length} MONITORED
          </span>
        </div>
      )}
    </div>
  );
}
