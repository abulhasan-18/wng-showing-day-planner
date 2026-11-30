import type { WeatherIconKind } from "@/lib/types";

interface WeatherIconProps {
  kind: WeatherIconKind;
  size?: number;
  className?: string;
}

export function WeatherIcon({
  kind,
  size = 20,
  className = "",
}: WeatherIconProps) {
  const shared = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (kind) {
    case "clear":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="4.2" fill="#f59e0b" stroke="#d97706" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" stroke="#d97706" />
        </svg>
      );
    case "partly-cloudy":
      return (
        <svg {...shared}>
          <circle cx="9.2" cy="8.5" r="3" fill="#fbbf24" stroke="#d97706" />
          <path d="M9.2 3v1.2M4 8.5H2.8M5.5 4.8l.9.9M12.9 4.8l-.9.9" stroke="#d97706" />
          <path
            d="M7.5 18.5h9a3.5 3.5 0 0 0 .4-7 4.7 4.7 0 0 0-9-1.1 3.4 3.4 0 0 0-.4 8.1Z"
            fill="#e2e8f0"
            stroke="#64748b"
          />
        </svg>
      );
    case "cloudy":
      return (
        <svg {...shared}>
          <path
            d="M6.8 18h10.4a3.6 3.6 0 0 0 .5-7.2 5 5 0 0 0-9.6-1.3A3.5 3.5 0 0 0 6.8 18Z"
            fill="#e2e8f0"
            stroke="#64748b"
          />
        </svg>
      );
    case "fog":
      return (
        <svg {...shared}>
          <path d="M4 9h16M3 13h18M5 17h14" stroke="#64748b" />
        </svg>
      );
    case "drizzle":
    case "rain":
      return (
        <svg {...shared}>
          <path
            d="M6.5 14.5h10.8a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2-1.2 3.3 3.3 0 0 0-2 8Z"
            fill="#e2e8f0"
            stroke="#475569"
          />
          <path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" stroke="#0284c7" />
        </svg>
      );
    case "freezing-rain":
      return (
        <svg {...shared}>
          <path
            d="M6.5 14.2h10.8a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2-1.2 3.3 3.3 0 0 0-2 8Z"
            fill="#e0f2fe"
            stroke="#0369a1"
          />
          <path d="M9 17.5l-1 2.8M15 17.5l-1 2.8" stroke="#0284c7" />
          <circle cx="12" cy="19.2" r="1.1" fill="#38bdf8" stroke="#0369a1" />
        </svg>
      );
    case "snow":
      return (
        <svg {...shared}>
          <path
            d="M6.5 14.2h10.8a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2-1.2 3.3 3.3 0 0 0-2 8Z"
            fill="#f1f5f9"
            stroke="#64748b"
          />
          <path d="M8.5 18.5h.01M12 19.5h.01M15.5 18.5h.01" stroke="#0284c7" strokeWidth={2.6} />
        </svg>
      );
    case "thunderstorm":
      return (
        <svg {...shared}>
          <path
            d="M6.5 14h10.8a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2-1.2 3.3 3.3 0 0 0-2 8Z"
            fill="#cbd5e1"
            stroke="#334155"
          />
          <path d="M13 14.5l-2.3 3.7h2.5L11.2 22" stroke="#d97706" />
        </svg>
      );
  }
}
