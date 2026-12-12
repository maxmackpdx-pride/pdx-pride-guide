import { useQuery } from "@tanstack/react-query";
import { fetchPortlandWeather } from "@/lib/portlandWeather";
import WeatherIcon from "@/components/hub/WeatherIcon";
import "./member-deck.css";

export default function HubWeather() {
  const { data } = useQuery({
    queryKey: ["portland-weather", "hub-feed", "today-plus-6"],
    queryFn: fetchPortlandWeather,
    staleTime: 600_000,
    gcTime: 3_600_000,
    refetchInterval: 1_800_000,
  });
  const today = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric",
  }).format(new Date());
  return <div className="zl-today">
    <span>Portland · {today}</span>
    {data && !data.isEstimate && <span>
      <WeatherIcon kind={data.currentIcon} size={18} label={data.condition}/>
      <strong>{data.currentTemp}°F</strong>
      <span>H {data.high}° · L {data.low}°</span>
    </span>}
  </div>;
}
