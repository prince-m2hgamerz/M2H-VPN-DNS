"use client";

import React from "react";
import type { VpnServerRecord } from "@/lib/types";

const COUNTRY_COORDS: Record<string, { x: number; y: number; label: string }> = {
  US: { x: 220, y: 165, label: "United States" },
  CA: { x: 210, y: 120, label: "Canada" },
  BR: { x: 325, y: 295, label: "Brazil" },
  GB: { x: 468, y: 120, label: "United Kingdom" },
  FR: { x: 482, y: 140, label: "France" },
  DE: { x: 505, y: 132, label: "Germany" },
  NL: { x: 492, y: 124, label: "Netherlands" },
  BE: { x: 488, y: 130, label: "Belgium" },
  CH: { x: 500, y: 146, label: "Switzerland" },
  AT: { x: 516, y: 142, label: "Austria" },
  IT: { x: 510, y: 158, label: "Italy" },
  SE: { x: 522, y: 96, label: "Sweden" },
  ES: { x: 464, y: 162, label: "Spain" },
  IN: { x: 678, y: 212, label: "India" },
  SG: { x: 752, y: 256, label: "Singapore" },
  JP: { x: 832, y: 166, label: "Japan" },
  KR: { x: 808, y: 168, label: "South Korea" },
  AU: { x: 822, y: 332, label: "Australia" },
};

export function WorldInfrastructureMap({
  servers,
  selectedCountry,
  onSelectCountry,
}: {
  servers: VpnServerRecord[];
  selectedCountry: string | null;
  onSelectCountry?: (code: string | null) => void;
}) {
  const byCountry = React.useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        name: string;
        total: number;
        online: number;
        degraded: number;
        avgLatency: number | null;
      }
    >();
    for (const s of servers) {
      const cur = map.get(s.country_code) || {
        code: s.country_code,
        name: s.country_name,
        total: 0,
        online: 0,
        degraded: 0,
        avgLatency: null,
      };
      cur.total += 1;
      if (s.enabled && s.status === "online") cur.online += 1;
      else if (s.enabled && s.status === "degraded") cur.degraded += 1;
      if (s.latency_ms) {
        cur.avgLatency =
          cur.avgLatency === null
            ? s.latency_ms
            : Math.round((cur.avgLatency + s.latency_ms) / 2);
      }
      map.set(s.country_code, cur);
    }
    return Array.from(map.values());
  }, [servers]);

  return (
    <div className="panel overflow-hidden p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Global Verified Infrastructure Topology
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Click a country pin to filter regional endpoints and inspect live status
          </p>
        </div>
        {selectedCountry ? (
          <button
            type="button"
            onClick={() => onSelectCountry?.(null)}
            className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Clear filter ({selectedCountry})
          </button>
        ) : null}
      </div>

      <div className="relative w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
        <svg viewBox="0 0 1000 420" className="h-auto w-full">
          {/* Clean minimalist continental silhouettes */}
          <g fill="var(--bg-muted)" stroke="var(--border-strong)" strokeWidth="1">
            {/* North America */}
            <path d="M95,70 L285,62 L320,120 L270,185 L215,215 L155,190 L110,130 Z" />
            {/* South America */}
            <path d="M265,228 L355,245 L380,310 L325,388 L280,360 L255,280 Z" />
            {/* Europe */}
            <path d="M445,84 L575,78 L585,155 L525,175 L452,168 L442,125 Z" />
            {/* Africa */}
            <path d="M452,186 L568,188 L592,265 L542,358 L480,330 L446,245 Z" />
            {/* Asia */}
            <path d="M585,78 L865,86 L885,180 L815,245 L720,262 L645,225 L590,170 Z" />
            {/* Australia */}
            <path d="M775,295 L875,295 L895,358 L815,375 L765,345 Z" />
          </g>

          {/* Subtle latitude / longitude grid */}
          <g stroke="var(--border)" strokeWidth="0.6" strokeDasharray="3 4">
            <line x1="0" y1="140" x2="1000" y2="140" />
            <line x1="0" y1="210" x2="1000" y2="210" />
            <line x1="0" y1="280" x2="1000" y2="280" />
            <line x1="500" y1="0" x2="500" y2="420" />
          </g>

          {byCountry.map((entry) => {
            const coord = COUNTRY_COORDS[entry.code];
            if (!coord) return null;
            const active = selectedCountry === entry.code;
            const color =
              entry.online > 0
                ? "var(--green)"
                : entry.degraded > 0
                  ? "var(--amber)"
                  : "var(--red)";
            return (
              <g
                key={entry.code}
                transform={`translate(${coord.x}, ${coord.y})`}
                onClick={() => onSelectCountry?.(active ? null : entry.code)}
                className="cursor-pointer"
              >
                <circle r={active ? 14 : 10} fill={color} opacity={active ? 0.28 : 0.16} />
                <circle
                  r={active ? 6.5 : 5}
                  fill={color}
                  stroke="var(--bg)"
                  strokeWidth="1.5"
                />
                <text
                  y={-10}
                  textAnchor="middle"
                  fill="var(--text)"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fontWeight={active ? "700" : "500"}
                >
                  {entry.code} ({entry.total})
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
