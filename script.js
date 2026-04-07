const elements = {
  locateBtn: document.querySelector("#locate-btn"),
  cityForm: document.querySelector("#city-form"),
  cityInput: document.querySelector("#city-input"),
  statusMessage: document.querySelector("#status-message"),
  dashboard: document.querySelector("#dashboard"),
  speakBtn: document.querySelector("#speak-btn"),
  spotlightHeading: document.querySelector("#spotlight-heading"),
  summaryText: document.querySelector("#summary-text"),
  bestMove: document.querySelector("#best-move"),
  goldenWindow: document.querySelector("#golden-window"),
  packList: document.querySelector("#pack-list"),
  locationName: document.querySelector("#location-name"),
  locationCoords: document.querySelector("#location-coords"),
  temperatureValue: document.querySelector("#temperature-value"),
  weatherDescription: document.querySelector("#weather-description"),
  sunsetTime: document.querySelector("#sunset-time"),
  daylightDetails: document.querySelector("#daylight-details"),
  moodScore: document.querySelector("#mood-score"),
  moodExplainer: document.querySelector("#mood-explainer"),
};

const weatherCodeMap = {
  0: "clear sky",
  1: "mostly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "foggy",
  48: "icy fog",
  51: "light drizzle",
  53: "drizzle",
  55: "heavy drizzle",
  56: "freezing drizzle",
  57: "dense freezing drizzle",
  61: "light rain",
  63: "rain",
  65: "heavy rain",
  66: "freezing rain",
  67: "strong freezing rain",
  71: "light snow",
  73: "snow",
  75: "heavy snow",
  77: "snow grains",
  80: "rain showers",
  81: "strong rain showers",
  82: "violent rain showers",
  85: "snow showers",
  86: "heavy snow showers",
  95: "thunderstorm",
  96: "storm with light hail",
  99: "storm with heavy hail",
};

let latestNarration = "";
const storageKey = "golden-hour-scout:last-place";

function setStatus(message, isError = false) {
  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = isError ? "#8f2d18" : "";
}

function setBusyState(isBusy) {
  elements.dashboard.classList.toggle("is-loading", isBusy);
  elements.locateBtn.disabled = isBusy;
  elements.cityInput.disabled = isBusy;
  elements.cityForm.querySelector("button").disabled = isBusy;
}

function formatTime(isoString, timeZone = undefined) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(isoString));
}

function hoursBetween(start, end) {
  return (new Date(end) - new Date(start)) / 36e5;
}

function getGoldenHourRange(sunsetISO, timeZone) {
  const sunset = new Date(sunsetISO);
  const start = new Date(sunset.getTime() - 60 * 60 * 1000);
  const end = new Date(sunset.getTime() - 15 * 60 * 1000);
  return `${formatTime(start.toISOString(), timeZone)} to ${formatTime(
    end.toISOString(),
    timeZone
  )}`;
}

function buildPackList(weather) {
  const items = [];

  if (weather.temperature_2m < 55) items.push("a warm layer");
  if (weather.apparent_temperature < weather.temperature_2m - 3) items.push("something windproof");
  if (weather.precipitation_probability >= 35) items.push("an umbrella");
  if (weather.wind_speed_10m >= 15) items.push("hair-tie or hat security");
  if (items.length === 0) items.push("just your phone and a little curiosity");

  return items.join(", ");
}

function scoreMood(weather, daylightHours) {
  let score = 58;

  if (weather.temperature_2m >= 62 && weather.temperature_2m <= 80) score += 16;
  if (weather.wind_speed_10m < 12) score += 8;
  if (weather.precipitation_probability < 25) score += 10;
  if (daylightHours > 11) score += 4;
  if ([0, 1, 2].includes(weather.weather_code)) score += 6;
  if ([63, 65, 81, 82, 95, 96, 99].includes(weather.weather_code)) score -= 18;

  return Math.max(18, Math.min(96, Math.round(score)));
}

function buildPlan(weather, daylight, placeName, timeZone) {
  const weatherLabel = weatherCodeMap[weather.weather_code] || "mixed weather";
  const daylightHours = hoursBetween(daylight.sunrise, daylight.sunset);
  const goldenWindow = getGoldenHourRange(daylight.sunset, timeZone);
  const moodScore = scoreMood(weather, daylightHours);

  let bestMove =
    "Take a relaxed walking route with a drink stop right before sunset.";

  if (weather.precipitation_probability >= 45) {
    bestMove =
      "Choose a covered patio, greenhouse, conservatory, or window-seat cafe and treat the weather as part of the atmosphere.";
  } else if (weather.temperature_2m > 84) {
    bestMove =
      "Aim for a shady lakeside, breezy overlook, or dusk picnic after the heat softens.";
  } else if (weather.temperature_2m < 52) {
    bestMove =
      "Plan a short photo walk that ends somewhere cozy with warm lighting and a hot drink.";
  } else if ([0, 1, 2].includes(weather.weather_code)) {
    bestMove =
      "This is a strong sunset-chasing night: head somewhere open, scenic, and easy to linger in.";
  }

  const summary = `${placeName} looks ${weatherLabel} with ${Math.round(
    weather.temperature_2m
  )}°F air, a feels-like temperature of ${Math.round(
    weather.apparent_temperature
  )}°F, and about ${weather.precipitation_probability}% rain risk. Sunset is at ${formatTime(
    daylight.sunset,
    timeZone
  )}, so your prettiest light should land roughly between ${goldenWindow}.`;

  return {
    summary,
    bestMove,
    goldenWindow,
    packList: buildPackList(weather),
    daylightHours,
    moodScore,
    weatherLabel,
  };
}

async function fetchJSON(url, errorMessage) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(errorMessage);
  }

  return response.json();
}

async function resolveCity(query) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    query
  )}&count=1&language=en&format=json`;
  const data = await fetchJSON(url, "City lookup failed.");

  if (!data.results || !data.results.length) {
    throw new Error("We could not find that city. Try a larger nearby city.");
  }

  const place = data.results[0];
  const nameParts = [place.name, place.admin1, place.country].filter(Boolean);

  return {
    latitude: place.latitude,
    longitude: place.longitude,
    name: nameParts.join(", "),
  };
}

async function fetchWeather(latitude, longitude) {
  const url =
    "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${latitude}&longitude=${longitude}` +
    "&current=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m" +
    "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto";

  return fetchJSON(url, "Weather data failed to load.");
}

async function fetchDaylight(latitude, longitude) {
  const url = `https://api.sunrise-sunset.org/json?lat=${latitude}&lng=${longitude}&formatted=0`;
  const data = await fetchJSON(url, "Daylight data failed to load.");

  if (data.status !== "OK") {
    throw new Error("Sunrise and sunset timing was unavailable.");
  }

  return data.results;
}

function updateUI(placeName, latitude, longitude, weatherData, daylight) {
  const { current: weather, timezone } = weatherData;
  const plan = buildPlan(weather, daylight, placeName, timezone);

  elements.spotlightHeading.textContent = `Your ${placeName} outing plan`;
  elements.summaryText.textContent = plan.summary;
  elements.bestMove.textContent = plan.bestMove;
  elements.goldenWindow.textContent = plan.goldenWindow;
  elements.packList.textContent = plan.packList;
  elements.locationName.textContent = placeName;
  elements.locationCoords.textContent = `${latitude.toFixed(2)}°, ${longitude.toFixed(
    2
  )}°`;
  elements.temperatureValue.textContent = `${Math.round(weather.temperature_2m)}°F`;
  elements.weatherDescription.textContent = `${plan.weatherLabel}, feels like ${Math.round(
    weather.apparent_temperature
  )}°F, winds ${Math.round(weather.wind_speed_10m)} mph`;
  elements.sunsetTime.textContent = formatTime(daylight.sunset, timezone);
  elements.daylightDetails.textContent = `Sunrise ${formatTime(
    daylight.sunrise,
    timezone
  )} • ${plan.daylightHours.toFixed(1)} daylight hours`;
  elements.moodScore.textContent = `${plan.moodScore}/100`;
  elements.moodExplainer.textContent =
    plan.moodScore >= 75
      ? "Excellent evening energy for a spontaneous plan."
      : plan.moodScore >= 55
        ? "Worth going out with a little strategy."
        : "Best with a cozy backup or indoor view.";

  latestNarration = `Golden Hour Scout update. ${plan.summary} Best move: ${plan.bestMove} Pack ${plan.packList}.`;

  localStorage.setItem(
    storageKey,
    JSON.stringify({
      name: placeName,
      latitude,
      longitude,
    })
  );
}

async function loadScout(place) {
  try {
    setBusyState(true);
    setStatus(`Building your outing plan for ${place.name}...`);

    const [weatherData, daylight] = await Promise.all([
      fetchWeather(place.latitude, place.longitude),
      fetchDaylight(place.latitude, place.longitude),
    ]);

    updateUI(
      place.name,
      place.latitude,
      place.longitude,
      weatherData,
      daylight
    );
    setStatus(`Plan ready for ${place.name}.`);
  } catch (error) {
    setStatus(error.message || "Something went wrong while loading data.", true);
  } finally {
    setBusyState(false);
  }
}

function handleGeolocation() {
  if (!("geolocation" in navigator)) {
    setStatus(
      "Geolocation is not available in this browser, so please search for a city instead.",
      true
    );
    return;
  }

  setStatus("Requesting your location...");

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const { latitude, longitude } = position.coords;
      const placeName = `Lat ${latitude.toFixed(2)}, Lon ${longitude.toFixed(2)}`;
      await loadScout({ latitude, longitude, name: placeName });
    },
    (error) => {
      const permissionMessage =
        error.code === error.PERMISSION_DENIED
          ? "Location access was denied. You can still search for a city manually."
          : "We could not read your location. Please try again or search manually.";
      setStatus(permissionMessage, true);
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
    }
  );
}

async function handleCitySearch(event) {
  event.preventDefault();
  const query = elements.cityInput.value.trim();

  if (!query) {
    setStatus("Type a city name first so I have somewhere to scout.", true);
    return;
  }

  try {
    setBusyState(true);
    setStatus(`Looking up ${query}...`);
    const place = await resolveCity(query);
    await loadScout(place);
  } catch (error) {
    setStatus(error.message || "City search failed.", true);
    setBusyState(false);
  }
}

function handleSpeak() {
  if (!("speechSynthesis" in window)) {
    setStatus("Speech synthesis is not supported in this browser.", true);
    return;
  }

  if (!latestNarration) {
    setStatus("Generate an outing plan before using narration.", true);
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(latestNarration);
  utterance.rate = 1;
  utterance.pitch = 1.02;
  window.speechSynthesis.speak(utterance);
  setStatus("Reading your outing plan aloud.");
}

function initialize() {
  elements.locateBtn.addEventListener("click", handleGeolocation);
  elements.cityForm.addEventListener("submit", handleCitySearch);
  elements.speakBtn.addEventListener("click", handleSpeak);

  if (!("speechSynthesis" in window)) {
    elements.speakBtn.disabled = true;
    elements.speakBtn.textContent = "Speech Unsupported";
  }

  const savedPlace = localStorage.getItem(storageKey);
  if (savedPlace) {
    try {
      const parsedPlace = JSON.parse(savedPlace);
      loadScout(parsedPlace);
      setStatus(`Loaded your last scout for ${parsedPlace.name}.`);
    } catch {
      localStorage.removeItem(storageKey);
    }
  }
}

initialize();
