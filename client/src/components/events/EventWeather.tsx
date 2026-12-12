import { useQuery } from "@tanstack/react-query";
import type { EventListing } from "@shared/multiDayEvents";
import { eventForecastTarget } from "@/lib/eventWeather";
import { fetchAreaEventWeather, fetchPortlandWeather, type PortlandWeather } from "@/lib/portlandWeather";
import WeatherIcon from "@/components/hub/WeatherIcon";
import "./EventWeather.css";

type Mode = "small" | "face" | "detail";

export default function EventWeather({ event, mode = "face" }: { event: EventListing; mode?: Mode }) {
  const target = eventForecastTarget(event);
  return target && <Forecast {...target} mode={mode} />;
}

function Forecast({ date, area, mode }: { date: string; area: readonly [number, number] | null; mode: Mode }) {
  const { data } = useQuery<Pick<PortlandWeather, "eventForecast">>({
    queryKey: area ? ["event-weather", ...area] : ["portland-weather", "hub-feed", "today-plus-6"],
    queryFn: area ? () => fetchAreaEventWeather(area) : fetchPortlandWeather,
    staleTime: 600000,
    gcTime: 3600000,
    retry: false,
  });
  const day = data?.eventForecast?.find(row => row.iso === date);
  if (!day) return null;
  const label = day.dateLabel + " · " + day.condition + " · High " + day.high + "°F · Low " + day.low + "°F";
  const range = <><WeatherIcon kind={day.icon} size={mode === "small" ? 13 : 16}/><span>{day.high}°{mode === "small" ? "/" : " / "}{day.low}°</span></>;
  if (mode === "detail") return <div>
    <dt>Forecast</dt>
    <dd>{day.condition}<span className="event-weather" aria-label={label}>{range}</span>
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
    </dd>
  </div>;
  return <span className="event-weather" role="img" aria-label={label} title={label + " · Open-Meteo"}>
    {range}{mode === "face" && <span className="event-weather__condition">{day.condition}</span>}
  </span>;
}
