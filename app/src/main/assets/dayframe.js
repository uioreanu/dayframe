(function () {
  "use strict";
  var android = window.DayframeAndroid;
  var preview = window.DAYFRAME_PREVIEW === true;
  var byId = function (id) { return document.getElementById(id); };
  var minute = 60000;
  var defaultPlace = { name: "Munich", latitude: 48.10, longitude: 11.53 };
  var storedSettings = read("settings");
  var settings = storedSettings || {
    theme: "auto", place: defaultPlace, stop: { name: "München Hbf", id: "" },
    showTransit: true, showAgenda: true, awake: true, brightness: 25, demo: preview
  };
  if (storedSettings) {
    var migratedSettings = false;
    [
      [["u", 3, "Boarding"], "bikeABoarding"], [["s", 7, "Boarding"], "bikeBBoarding"],
      [["u", 3, "Minutes"], "bikeAMinutes"], [["s", 7, "Minutes"], "bikeBMinutes"]
    ].forEach(function (mapping) {
      var oldKey = mapping[0].join("");
      if (settings[oldKey] !== undefined) {
        if (settings[mapping[1]] === undefined) settings[mapping[1]] = settings[oldKey];
        delete settings[oldKey];
        migratedSettings = true;
      }
    });
    if (migratedSettings) write("settings", settings);
  }
  var sources = {};
  var generation = 0;
  var resolvedStops = {};
  var lastClockMinute = -1;
  var lastRenderMinute = -1;
  var endpoints = {
    forecast: "https://api.open-meteo.com/v1/forecast",
    places: "https://geocoding-api.open-meteo.com/v1/search",
    stops: "https://www.mvg.de/api/bgw-pt/v3/locations",
    nearby: "https://www.mvg.de/api/bgw-pt/v3/stations/nearby",
    departures: "https://www.mvg.de/api/bgw-pt/v3/departures",
    routes: "https://www.mvg.de/api/bgw-pt/v3/routes"
  };
  function read(key) {
    try { return JSON.parse(localStorage.getItem("dayframe." + key)); }
    catch (error) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem("dayframe." + key, JSON.stringify(value)); }
    catch (error) { /* The display still works when storage is denied. */ }
  }
  var googleSyncFields = ["address", "stop", "direction", "inDestinations", "outDestinations",
    "school", "work", "schoolName", "workName", "walkBoarding", "walkLines", "walkMinutes",
    "bikeABoarding", "bikeBBoarding", "bikeAMinutes", "bikeBMinutes", "driveCoordinates"];
  function googleSyncSettings(source) {
    var result = {};
    googleSyncFields.forEach(function (key) {
      if (source[key] !== undefined) result[key] = source[key];
    });
    return result;
  }
  function syncGoogleAccount() {
    if (!android || !android.syncGoogleDrive) {
      say("google-sync-status", "Google account sync is available in the Android app.");
      return;
    }
    say("google-sync-status", "Connecting to Google Drive…");
    android.syncGoogleDrive(JSON.stringify({ schemaVersion: 1,
      updatedAt: Number(settings.driveSyncUpdatedAt) || 0, settings: googleSyncSettings(settings) }));
  }
  window.dayframeGoogleSyncResult = function (result) {
    if (!result || !result.ok) {
      say("google-sync-status", result && result.message ? result.message : "Google account sync failed. Try again.");
      return;
    }
    var wasOpen = !byId("settings-overlay").hidden;
    var remote = result.settings || {};
    googleSyncFields.forEach(function (key) {
      if (remote[key] !== undefined) settings[key] = remote[key];
    });
    settings.driveSyncEnabled = true;
    settings.driveSyncUpdatedAt = Number(result.updatedAt) || Date.now();
    write("settings", settings);
    resetSources();
    tick(true);
    if (wasOpen) openSettings();
    say("google-sync-status", result.message || "Google account settings are synced.");
  };
  function node(tag, name, value) {
    var element = document.createElement(tag);
    if (name) element.className = name;
    if (value !== undefined) element.textContent = value;
    return element;
  }
  function say(id, value) { byId(id).textContent = value; }
  function pad(number) { return ("0" + number).slice(-2); }
  function clock(date) { return pad(date.getHours()) + ":" + pad(date.getMinutes()); }
  function degrees(number) { return typeof number === "number" ? Math.round(number) + "°" : "—"; }
  function weekDay(date) { return date.toLocaleDateString("en-GB", { weekday: "short" }); }
  function dayStart(date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); }
  function upcomingLabel(date, now) {
    return +dayStart(date) === +dayStart(now) ? "Today" : weekDay(date);
  }
  function request(endpoint, params) {
    var url = android ? "/data/" + endpoint : endpoints[endpoint];
    var query = Object.keys(params).map(function (key) {
      return encodeURIComponent(key) + "=" + encodeURIComponent(params[key]);
    }).join("&");
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", url + "?" + query);
      xhr.timeout = 13000;
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) {
          var error = new Error("Provider returned HTTP " + xhr.status);
          error.status = xhr.status;
          reject(error);
          return;
        }
        try { resolve(JSON.parse(xhr.responseText)); }
        catch (error) { reject(error); }
      };
      xhr.onerror = xhr.ontimeout = function () { reject(new Error("Could not reach data provider")); };
      xhr.send();
    });
  }
  function forecast() {
    return request("forecast", {
      latitude: settings.place.latitude, longitude: settings.place.longitude,
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m",
      hourly: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max",
      forecast_days: 7, timezone: "auto", timeformat: "unixtime"
    }).then(function (data) {
      if (!data.current || !data.hourly || !data.daily || !Array.isArray(data.daily.time)) {
        throw new Error("Forecast format changed");
      }
      return data;
    });
  }
  function locations(query) {
    return request("stops", { query: query }).then(function (results) {
      if (!Array.isArray(results)) throw new Error("Stop search format changed");
      return results;
    });
  }
  function station(item) {
    var distance = Number.isFinite(item.distanceInMeters) ? Math.round(item.distanceInMeters) + " m" : "";
    return { id: item.globalId, name: item.name, detail: [item.place, distance].filter(Boolean).join(" · "),
      latitude: item.latitude, longitude: item.longitude };
  }
  function stations(results) {
    return results.filter(function (item) { return item.globalId && item.name; }).map(station);
  }
  function findStops(query) { return locations(query).then(stations); }
  function addressMatches(query) {
    return locations(query).then(function (results) {
      return results.filter(function (item) {
        return (item.type === "ADDRESS" || item.type === "STREET") && coordinates(item);
      }).map(function (item) {
        return {
          name: item.name || [item.street, item.houseNumber].filter(Boolean).join(" ") || query,
          detail: item.place || "", latitude: item.latitude, longitude: item.longitude
        };
      });
    });
  }
  function coordinates(place) {
    return place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude);
  }
  function normalized(name) {
    return String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  var destinationCache = read("destinationLocations") || {};
  var directionPending = false;
  var directionReadyAt = 0;
  function estimateDirection(origin, target) {
    if (!coordinates(origin) || !coordinates(target)) return "";
    var center = { latitude: 48.1374, longitude: 11.5755 };
    var legX = (target.longitude - origin.longitude) * .67;
    var legY = target.latitude - origin.latitude;
    var centerX = (center.longitude - origin.longitude) * .67;
    var centerY = center.latitude - origin.latitude;
    var projection = legX * centerX + legY * centerY;
    var lengths = Math.sqrt((legX * legX + legY * legY) * (centerX * centerX + centerY * centerY));
    if (!lengths || Math.abs(projection / lengths) < .25) return "";
    return projection > 0 ? "in" : "out";
  }
  function directionFor(item, stop) {
    var destination = normalized(item.destination);
    function listed(names) {
      return (names || "").split(",").some(function (name) {
        var term = normalized(name);
        return !!term && destination.indexOf(term) !== -1;
      });
    }
    if (listed(settings.inDestinations)) return "in";
    if (listed(settings.outDestinations)) return "out";
    if (settings.demo) return item.demoDirection || "";
    return estimateDirection(stop, destinationCache[destination] && destinationCache[destination].location);
  }
  function resolveDirections(rows, stop) {
    if (directionPending || Date.now() < directionReadyAt || !coordinates(stop)) return;
    var unique = [];
    var attempts = {};
    rows.forEach(function (item) {
      var key = normalized(item.destination);
      if (key && !attempts[key] && (!destinationCache[key] || Date.now() - destinationCache[key].at > 7 * 86400000)) {
        attempts[key] = true;
        unique.push({ key: key, name: item.destination });
      }
    });
    if (!unique.length) return;
    directionPending = true;
    directionReadyAt = Date.now() + 45000;
    Promise.all(unique.slice(0, 6).map(function (destination) {
      return findStops(destination.name).then(function (matches) {
        var options = matches.filter(function (candidate) { return coordinates(candidate); });
        var exact = options.filter(function (candidate) { return normalized(candidate.name) === destination.key; });
        var location = exact.length === 1 ? exact[0] : options.length === 1 ? options[0] : null;
        destinationCache[destination.key] = { at: Date.now(), location: location };
      }, function () { /* Keep network failures eligible for a later retry. */ });
    })).then(function () {
      directionPending = false;
      var keys = Object.keys(destinationCache);
      if (keys.length > 200) {
        keys.sort(function (a, b) { return destinationCache[b].at - destinationCache[a].at; });
        keys.slice(200).forEach(function (key) { delete destinationCache[key]; });
      }
      write("destinationLocations", destinationCache);
      render();
    });
  }
  function departures() {
    var stop = settings.stop;
    var remembered = read("resolvedStop");
    var resolved = stop.id ? stop : resolvedStops[stop.name] ||
      (remembered && remembered.name === stop.name && remembered.id ? remembered : null);
    return (resolved && coordinates(resolved) ? Promise.resolve(resolved) : findStops(stop.name).then(function (matches) {
      var exact = matches.filter(function (candidate) {
        return candidate.name.toLowerCase() === stop.name.toLowerCase();
      });
      var chosen = stop.id ? exact.filter(function (candidate) { return candidate.id === stop.id; })[0] : exact[0];
      chosen = chosen || resolved;
      if (!chosen) throw new Error("Choose a stop in Settings");
      resolvedStops[stop.name] = chosen;
      write("resolvedStop", chosen);
      return chosen;
    }, function (error) {
      if (resolved) return resolved;
      throw error;
    })).then(function (selected) {
      return request("departures", { globalId: selected.id, limit: 32 }).then(function (data) {
        if (!Array.isArray(data)) throw new Error("Departures format changed");
        return { stop: selected, rows: data.map(function (item) {
          var planned = Number(item.plannedDepartureTime);
          var real = Number(item.realtimeDepartureTime);
          return {
            line: item.label || item.line || "—", mode: item.transportType || "",
            destination: item.destination || "Destination unavailable",
            time: item.cancelled || !item.realtime ? planned : (real || planned),
            delay: item.realtime ? Number(item.delayInMinutes) || 0 : 0,
            cancelled: item.cancelled === true, realtime: item.realtime === true,
            incident: (Array.isArray(item.messages) ? item.messages : []).filter(function (message) {
              return message && message.type === "INCIDENT" && typeof message.text === "string";
            }).map(function (message) { return message.text; })[0]
          };
        }).filter(function (row) { return row.time > 0; }) };
      });
    });
  }
  function createSource(name, identity, interval, maxAge, load) {
    var key = name + "." + identity;
    var cached = read(name);
    cached = cached && cached.key === key ? cached : null;
    return { name: name, key: key, interval: interval, maxAge: maxAge, load: load,
      result: cached, next: 0, pending: false, failed: false };
  }
  function resetSources() {
    generation += 1;
    sources = {
      weather: createSource("weather", "7d-wind:" + settings.place.latitude + "," + settings.place.longitude, 30 * minute, 180 * minute, forecast),
      transit: createSource("transit", settings.stop.id || settings.stop.name, 90 * 1000, 5 * minute, departures)
    };
  }
  function updateSource(source, now, force) {
    if (source.pending || (!force && now < source.next)) return;
    var currentGeneration = generation;
    source.pending = true;
    source.load().then(function (data) {
      if (currentGeneration !== generation) return;
      source.result = { key: source.key, at: Date.now(), data: data };
      source.next = Date.now() + source.interval;
      source.pending = source.failed = false;
      write(source.name, source.result);
      render();
    }, function () {
      if (currentGeneration !== generation) return;
      source.next = Date.now() + (source.failed ? Math.min(source.interval, 5 * minute) : minute);
      source.pending = false;
      source.failed = true;
      render();
    });
  }
  function sourceData(source, now) {
    return source.result && now - source.result.at <= source.maxAge ? source.result.data : null;
  }
  function pump(force) {
    if (document.hidden || settings.demo) return;
    var now = Date.now();
    updateSource(sources.weather, now, force);
    if (window.dayframeCommutes.active(settings)) window.dayframeCommutes.refresh(settings, request, now, force, render);
    else if (settings.showTransit) updateSource(sources.transit, now, force);
    window.dayframeDrive.refresh(settings, request, new Date(now), false, render);
  }
  function stamp(source, valid, freshPrefix) {
    if (!source.result || !valid) return source.failed ? "Unavailable" : "Connecting…";
    var old = Date.now() - source.result.at > source.interval * 1.25;
    return (source.failed || old ? "Cached " : freshPrefix || "Updated ") + clock(new Date(source.result.at));
  }
  function demoWeather(now) {
    var offset = -now.getTimezoneOffset() * 60;
    var start = +dayStart(now) / 1000;
    var days = Array.from({ length: 7 }, function (_, index) { return start + index * 86400; });
    var times = Array.from({ length: 168 }, function (_, index) { return start + index * 3600; });
    var temp = times.map(function (_, index) {
      return Math.round(7 + Math.sin((index - 7) * Math.PI / 12) * 5 + Math.floor(index / 24) % 4);
    });
    return {
      utc_offset_seconds: offset,
      current: { temperature_2m: 8, apparent_temperature: 5, relative_humidity_2m: 72,
        weather_code: 2, is_day: 1, wind_speed_10m: 14 },
      hourly: {
        time: times, temperature_2m: temp,
        apparent_temperature: temp.map(function (value, index) { return value - 2 - (index % 3 === 0 ? 1 : 0); }),
        wind_speed_10m: times.map(function (_, index) { return 7 + index % 17; }),
        relative_humidity_2m: temp.map(function (value) { return 97 - value * 3; }),
        precipitation_probability: times.map(function (_, index) { return index % 24 >= 17 ? 58 : 20; }),
        weather_code: times.map(function (_, index) { return index % 24 >= 17 ? 61 : 2; })
      },
      daily: { time: days, weather_code: [2, 61, 3, 73, 0, 95, 45],
        temperature_2m_max: [12, 9, 8, 3, 11, 13, 9], temperature_2m_min: [4, 3, 3, -2, 5, 6, 3],
        precipitation_probability_max: [58, 90, 30, 65, 12, 92, 24], wind_speed_10m_max: [14, 21, 12, 15, 8, 34, 9],
        sunrise: days.map(function (time) { return time + 7 * 3600; }),
        sunset: days.map(function (time) { return time + 18 * 3600; }) }
    };
  }
  function demoTransit(now) {
    return { rows: [
      { line: "10", mode: "SBAHN", destination: "Regional destination", delay: 0, realtime: true, demoDirection: "out" },
      { line: "134", mode: "BUS", destination: "Fürstenried West", delay: 2, realtime: true, demoDirection: "out" },
      { line: "10", mode: "SBAHN", destination: "Central station", delay: 0, realtime: true, demoDirection: "in" },
      { line: "63", mode: "BUS", destination: "Rotkreuzplatz", cancelled: true, demoDirection: "in" }
    ].map(function (row, index) {
      row.time = +now + [4, 9, 13, 18][index] * minute;
      return row;
    }) };
  }
  function usingTheme(now) {
    if (settings.theme !== "auto") return settings.theme;
    var weather = settings.demo ? demoWeather(now) : sourceData(sources.weather, +now);
    var daily = weather && weather.daily;
    var time = +now / 1000;
    if (daily && daily.sunrise && daily.sunset && daily.sunrise.length === daily.sunset.length) {
      var index = daily.sunrise.findIndex(function (sunrise) {
        return typeof sunrise === "number" &&
          indexForDay(sunrise, weather.utc_offset_seconds) === indexForDay(time, weather.utc_offset_seconds);
      });
      if (index >= 0 && typeof daily.sunset[index] === "number") {
        return time >= daily.sunrise[index] && time < daily.sunset[index] ? "day" : "night";
      }
    }
    return now.getHours() >= 21 || now.getHours() < 7 ? "night" : "day";
  }
  function indexForDay(seconds, offset) { return Math.floor((seconds + (offset || 0)) / 86400); }
  function applyDisplay(now) {
    var theme = usingTheme(now);
    document.body.setAttribute("data-theme", theme);
    var toggleLabel = theme === "night" ? "Switch to Day mode" : "Switch to Night mode";
    byId("toggle-theme").setAttribute("aria-label", toggleLabel);
    byId("toggle-theme").setAttribute("title", toggleLabel);
    if (android) android.display(settings.awake, theme === "night" ? Number(settings.brightness) : 0);
    if (screenLock && (!settings.awake || document.hidden)) screenLock.release();
    if (!android && !screenLock && !lockPending && settings.awake && !document.hidden && navigator.wakeLock) {
      lockPending = true;
      navigator.wakeLock.request("screen").then(function (lock) {
        lockPending = false;
        screenLock = lock;
        lock.addEventListener("release", function () { screenLock = null; });
        if (!settings.awake || document.hidden) lock.release();
      }, function () { lockPending = false; });
    }
  }
  var screenLock = null;
  var lockPending = false;
  function futureHours(weather, now) {
    if (!weather) return [];
    var data = weather.hourly;
    var cutoff = Math.floor(+now / 3600000) * 3600;
    return data.time.map(function (time, index) {
      return { time: time, temperature: data.temperature_2m[index], rain: data.precipitation_probability[index] };
    }).filter(function (hour) { return hour.time >= cutoff && typeof hour.temperature === "number"; }).slice(0, 12);
  }
  function renderDepartures(transit, now) {
    var list = byId("departures");
    list.textContent = "";
    var direction = settings.direction || "all";
    var upcoming = transit ? transit.rows.filter(function (row) { return row.time >= +now - 30000; })
      .sort(function (a, b) { return a.time - b.time; }) : [];
    if (direction !== "all" && !settings.demo && transit && !document.hidden) resolveDirections(upcoming, transit.stop);
    var rows = upcoming.filter(function (row) {
      return direction === "all" || directionFor(row, transit.stop) === direction;
    }).slice(0, 4);
    Array.prototype.forEach.call(byId("direction-picker").children, function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-direction") === direction));
    });
    rows.forEach(function (item) {
      var row = node("div", "row");
      var line = node("span", "line", item.line);
      line.setAttribute("data-mode", item.mode);
      row.appendChild(line);
      row.appendChild(node("span", "destination", item.destination));
      if (item.cancelled) row.appendChild(node("span", "exception", "Cancelled"));
      else if (item.delay > 0) row.appendChild(node("span", "exception", "+" + item.delay));
      row.appendChild(node("span", "eta", item.cancelled || !item.realtime ? clock(new Date(item.time)) :
        Math.max(0, Math.ceil((item.time - +now) / minute)) + " min"));
      list.appendChild(row);
    });
    say("stop-name", transit && transit.stop ? transit.stop.name : settings.stop.name);
    var affected = rows.filter(function (row) { return row.incident; })[0];
    var message = affected ? affected.line + " · " + affected.incident :
      rows.length ? "" : transit ? (directionPending ? "Looking up destinations…" :
        upcoming.length && direction !== "all" ? "No departures matched. Try Both or fine-tune the direction in Settings." : "No upcoming departures in this feed.") :
        sources.transit.failed ? "Departures unavailable. Check your stop in Settings." : "Fetching departures…";
    say("transit-status", message);
    byId("transit-status").className = affected ? "empty incident" : "empty";
    byId("transit-status").title = affected ? message : "";
    byId("transit-status").hidden = !message;
    return rows;
  }
  var calendar = { state: "waiting", events: [] };
  var calendarNext = 0;
  function refreshCalendar(force) {
    if (!android || settings.demo || !settings.showAgenda || document.hidden || (!force && Date.now() < calendarNext)) return;
    var now = new Date();
    var until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    calendarNext = Date.now() + 3 * minute;
    android.loadCalendar(+now, +until);
  }
  window.dayframeCalendar = function (result) {
    calendar = result;
    render();
  };
  function renderEvents(now) {
    var list = byId("events");
    list.textContent = "";
    var demoEvent = [{ title: "Coffee in town", start: +now + 90 * minute },
      { title: "Dinner with friends", start: +now + 4 * 60 * minute },
      { title: "Swim practice", start: +now + 23 * 60 * minute }];
    var items = (settings.demo ? demoEvent : calendar.events).filter(function (event) {
      return !event.end || event.end > +now;
    }).sort(function (a, b) { return a.start - b.start; });
    var timed = items.filter(function (event) { return !event.allDay; });
    var allDay = items.filter(function (event) {
      return event.allDay && !/^(?:week|calendar week|kw|kalenderwoche)\s*\d{1,2}(?:\s+(?:of\s+)?\d{4})?$/i.test(event.title.trim());
    });
    function addRow(container, event, next) {
      var row = node("div", "agenda-row" + (next ? " is-next" : ""));
      var date = new Date(event.start);
      var label = event.allDay ? event.dayLabel : upcomingLabel(date, now);
      var eventTime = event.allDay ? label + " · All day" : label + " · " + clock(date);
      row.appendChild(node("time", "event-time", eventTime));
      var title = node("span", "event", event.title);
      title.title = event.title;
      row.appendChild(title);
      container.appendChild(row);
    }
    var shown = timed.concat(allDay).slice(0, settings.layout === "numbers" ? 3 : 2);
    shown.forEach(function (event) { addRow(list, event, timed[0] === event); });
    var fullAgenda = byId("agenda-details");
    fullAgenda.textContent = "";
    items.forEach(function (event) { addRow(fullAgenda, event, timed[0] === event); });
    byId("open-agenda").disabled = !items.length;
    byId("connect-calendar").hidden = !android || settings.demo || calendar.state !== "permission";
    say("agenda-empty", shown.length ? "" : items.length ? "More in Agenda." : !android ? "Connect your device calendar in the Android app." :
      calendar.state === "permission" ? "Connect a calendar already synced to this tablet." :
      calendar.state === "error" ? "Calendar unavailable." :
      calendar.state === "ready" ? "No events in the next 7 days." : "Loading calendar…");
    byId("agenda-empty").hidden = !!shown.length;
    return items;
  }
  function render() {
    var now = new Date();
    lastRenderMinute = Math.floor(+now / minute);
    var weather = settings.demo ? demoWeather(now) : sourceData(sources.weather, +now);
    var transit = settings.demo ? demoTransit(now) : sourceData(sources.transit, +now);
    if (document.body.getAttribute("data-theme") !== usingTheme(now)) applyDisplay(now);
    say("place", settings.place.name);
    say("weather-status", settings.demo ? "Example" : stamp(sources.weather, weather, "As of "));
    byId("transit-card").hidden = !settings.showTransit;
    byId("agenda-card").hidden = !settings.showAgenda;
    var hours = futureHours(weather, now);
    var commutes = window.dayframeCommutes.render(settings, +now);
    window.dayframeDrive.render(settings, now);
    var rows = settings.showTransit && !commutes ? renderDepartures(transit, now) : [];
    var agenda = settings.showAgenda ? renderEvents(now) : [];
    window.dayframeWeather.render(weather, now);
    var facts = [];
    var wet = hours.slice(0, 6).filter(function (point) { return point.rain >= 55; })[0];
    var disruption = rows.filter(function (row) { return row.cancelled || row.delay >= 5 || row.incident; })[0];
    var current = weather && weather.current;
    if (current && typeof current.temperature_2m === "number") {
      facts.push("It's " + degrees(current.temperature_2m) +
        (typeof current.apparent_temperature === "number" ? " and feels like " + degrees(current.apparent_temperature) : "") + ".");
    }
    var high = weather && weather.daily.temperature_2m_max[0];
    if (wet) facts.push("Rain is likely around " + clock(new Date(wet.time * 1000)) + ".");
    else if (typeof high === "number") facts.push("Today's high is " + degrees(high) + ".");
    var commuteBriefing = (commutes && window.dayframeCommutes.briefing(settings, +now)) ||
      window.dayframeDrive.briefing(settings, now);
    if (commuteBriefing) facts.push(commuteBriefing);
    else if (disruption) {
      if (disruption.cancelled) facts.push("A " + disruption.line + " departure is cancelled.");
      else if (disruption.delay >= 5) facts.push("The " + disruption.line + " is " + disruption.delay + " minutes late.");
      else facts.push("There's a service alert on the " + disruption.line + ".");
    } else if (rows.length) {
      facts.push("The next " + rows[0].line + " is " + (rows[0].realtime ? "expected" : "scheduled") +
        " at " + clock(new Date(rows[0].time)) + ".");
    }
    var nextEvent = agenda.filter(function (event) { return !event.allDay && event.start >= +now; })[0];
    if (nextEvent) {
      var eventDate = new Date(nextEvent.start);
      facts.push("Your next event is " + upcomingLabel(eventDate, now).toLowerCase() + " at " + clock(eventDate) + ".");
    }
    var fallback = facts.slice();
    if (nextEvent) fallback[fallback.length - 1] = upcomingLabel(eventDate, now) + " at " +
      clock(eventDate) + " · " + nextEvent.title.slice(0, 60).replace(/[.!?]+$/, "") + ".";
    var cancellation = commutes ? window.dayframeCommutes.cancellation(settings, +now) : "";
    if (!cancellation && disruption && disruption.cancelled) cancellation = disruption.line + " cancelled";
    var eventMinutes = nextEvent ? Math.ceil((nextEvent.start - +now) / minute) : Infinity;
    var alert = cancellation;
    if (!alert && eventMinutes <= 60) alert = nextEvent.title + (eventMinutes ? " in " + eventMinutes + " min" : " now");
    if (!alert && wet && wet.time * 1000 <= +now + 2 * 60 * minute) {
      alert = "Rain likely around " + clock(new Date(wet.time * 1000));
    }
    var reportedDelay = commuteBriefing && commuteBriefing.match(/(\d+) minutes/);
    if (!alert && reportedDelay && Number(reportedDelay[1]) >= 5) alert = commuteBriefing;
    if (!alert && disruption && disruption.delay >= 5) alert = disruption.line + " · " + disruption.delay + " min late";
    if (!alert && disruption && disruption.incident) alert = disruption.line + " · Service alert";
    var alertButton = byId("day-alert");
    alertButton.textContent = alert || "";
    alertButton.hidden = !alert;
    fitTabletLayout();
    if (!fallback.length) fallback.push("No live updates are available yet.");
    if (fallback.length < 2) fallback.push("The dashboard will update when more data arrives.");
    window.dayframeBriefing(fallback, facts, {
      endpoint: settings.aiEndpoint, token: settings.aiToken, demo: settings.demo, refresh: render
    }, function (summary) {
      say("briefing-full", summary);
    });
    var status = settings.demo ? "Example data · change this in Settings" :
      (navigator.onLine === false ? "Offline · showing available cached data" : "Weather " + stamp(sources.weather, weather).toLowerCase() +
        (commutes ? " · Routes by MVG" : settings.showTransit ? " · Transit " + stamp(sources.transit, transit).toLowerCase() : ""));
    say("status", status);
  }
  function tick(force) {
    var now = new Date();
    var thisMinute = Math.floor(+now / minute);
    if (thisMinute !== lastClockMinute || force) {
      lastClockMinute = thisMinute;
      say("clock", clock(now));
      byId("clock").dateTime = now.toISOString();
      say("date", now.toLocaleDateString("en-GB", { weekday: "long" }) + ", " +
        now.toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
      applyDisplay(now);
    }
    pump(force);
    refreshCalendar(force);
    if (thisMinute !== lastRenderMinute || force) render();
  }
  function options(id, values, field) {
    var select = byId(id);
    select.textContent = "";
    values.forEach(function (value) {
      var label = value.name + (value.detail ? " · " + value.detail : "");
      var option = node("option", "", label);
      option.value = JSON.stringify(value);
      select.appendChild(option);
    });
    if (values.length) select.selectedIndex = 0;
    byId(field).setAttribute("aria-invalid", values.length ? "false" : "true");
  }
  var searchSequence = { place: 0, stop: 0, address: 0, nearby: 0 };
  function search(kind) {
    var field = kind + "-query";
    var value = byId(field).value.trim();
    var current = ++searchSequence[kind];
    if (value.length < 2) { say("settings-status", "Enter at least two characters."); return; }
    say("settings-status", "Searching…");
    if (kind === "stop") searchSequence.nearby += 1;
    if (kind === "address") {
      searchSequence.nearby += 1;
      options("address-result", [], field);
    }
    var lookup = kind === "stop" ? findStops(value) : kind === "address" ? addressMatches(value) :
      request("places", { name: value, count: 8, language: "en" })
      .then(function (response) {
        return (response.results || []).map(function (place) {
          return { name: place.name, latitude: place.latitude, longitude: place.longitude,
            detail: [place.admin1, place.country].filter(Boolean).join(", ") };
        });
      });
    lookup.then(function (results) {
      if (current !== searchSequence[kind]) return;
      if (results.length) options(kind + "-result", results, field);
      say("settings-status", results.length ? (kind === "address" ? "Choose the matching address, then find nearby stops." :
        "Choose a result, then save.") : "No results found.");
    }, function () {
      if (current === searchSequence[kind]) say("settings-status", "Search unavailable. Try again when online.");
    });
  }
  function nearbyStops() {
    var value = byId("address-result").value;
    if (!value) {
      say("settings-status", "Find and select a matching home address first.");
      return;
    }
    var address = JSON.parse(value);
    var current = ++searchSequence.nearby;
    searchSequence.stop += 1;
    say("settings-status", "Looking up nearby stops…");
    request("nearby", { latitude: address.latitude, longitude: address.longitude }).then(function (results) {
      if (current !== searchSequence.nearby) return;
      var stops = Array.isArray(results) ? stations(results).slice(0, 12) : [];
      if (stops.length) options("stop-result", stops, "stop-query");
      say("settings-status", stops.length ? "Choose a nearby stop and save." : "No nearby stops found. You can also search by stop name.");
    }, function () {
      if (current === searchSequence.nearby) say("settings-status", "Nearby stop search unavailable. Try searching by stop name.");
    });
  }
  function openSettings() {
    window.dayframeCommutes.openSettings(settings);
    window.dayframeDrive.showKeyStatus();
    byId("app-version").textContent = android && android.getVersionLabel ? android.getVersionLabel() : "Dayframe 3.10.6 · build 23";
    byId("drive-coordinates").value = settings.driveCoordinates || "";
    byId("theme").value = settings.theme;
    byId("show-transit").checked = settings.showTransit;
    byId("show-agenda").checked = settings.showAgenda;
    byId("keep-awake").checked = settings.awake;
    byId("night-brightness").value = settings.brightness;
    byId("prefer-demo").checked = settings.demo;
    byId("ai-endpoint").value = settings.aiEndpoint || "";
    byId("ai-token").value = settings.aiToken || "";
    byId("google-sync-enabled").checked = Boolean(settings.driveSyncEnabled);
    byId("place-query").value = "";
    byId("stop-query").value = "";
    byId("address-query").value = settings.address ? settings.address.name + (settings.address.detail ? ", " + settings.address.detail : "") : "";
    byId("direction-setting").value = settings.direction || "all";
    byId("in-destinations").value = settings.inDestinations || "";
    byId("out-destinations").value = settings.outDestinations || "";
    byId("brightness-option").hidden = byId("night-brightness").hidden = !android;
    if (!android) byId("night-brightness").style.display = "none";
    options("place-result", [settings.place], "place-query");
    options("stop-result", [settings.stop], "stop-query");
    options("address-result", settings.address ? [settings.address] : [], "address-query");
    say("settings-status", "");
    say("google-sync-status", settings.driveSyncEnabled ? "Google account sync is on." : "Not connected.");
    byId("settings-overlay").hidden = false;
    byId("theme").focus();
  }
  window.dayframeCloseSettings = function () {
    if (!byId("privacy-overlay").hidden) {
      byId("privacy-overlay").hidden = true;
      byId("open-privacy").focus();
      return true;
    }
    if (!byId("agenda-overlay").hidden) {
      byId("agenda-overlay").hidden = true;
      byId("open-agenda").focus();
      return true;
    }
    if (window.dayframeWeather.closeDetail()) return true;
    if (window.dayframeCommutes.close()) return true;
    if (!byId("briefing-overlay").hidden) {
      byId("briefing-overlay").hidden = true;
      byId("briefing").focus();
      return true;
    }
    if (byId("settings-overlay").hidden) return false;
    searchSequence.place += 1;
    searchSequence.stop += 1;
    searchSequence.address += 1;
    searchSequence.nearby += 1;
    byId("settings-overlay").hidden = true;
    byId("configure").focus();
    return true;
  };
  var forceGoogleSync = false;
  byId("google-sync-now").onclick = function () {
    forceGoogleSync = true;
    byId("google-sync-enabled").checked = true;
    byId("settings").requestSubmit();
  };
  byId("settings").addEventListener("submit", function (event) {
    event.preventDefault();
    var previousSyncSettings = JSON.stringify(googleSyncSettings(settings));
    var wasSyncEnabled = Boolean(settings.driveSyncEnabled);
    var endpoint = byId("ai-endpoint").value.trim();
    var token = byId("ai-token").value.trim();
    var coordinates = byId("drive-coordinates").value.trim();
    if (coordinates && !window.dayframeDrive.parseCoordinates(coordinates)) {
      say("settings-status", "Enter latitude, longitude for the work address, or leave it blank.");
      return;
    }
    if ((endpoint || token) && (!/^https:\/\/[^\s/@?#]+\/dayframe\/briefing$/.test(endpoint) || !/^[a-zA-Z0-9._~-]{16,128}$/.test(token))) {
      say("settings-status", "Enter an HTTPS URL ending in /dayframe/briefing and its service token, or clear both fields.");
      return;
    }
    settings.aiEndpoint = endpoint;
    settings.aiToken = token;
    var previousCoordinates = settings.driveCoordinates || "";
    settings.theme = byId("theme").value;
    settings.place = JSON.parse(byId("place-result").value);
    settings.stop = JSON.parse(byId("stop-result").value);
    settings.address = byId("address-query").value.trim() && byId("address-result").value ? JSON.parse(byId("address-result").value) : null;
    settings.direction = byId("direction-setting").value;
    settings.inDestinations = byId("in-destinations").value;
    settings.outDestinations = byId("out-destinations").value;
    settings.showTransit = byId("show-transit").checked;
    settings.showAgenda = byId("show-agenda").checked;
    settings.awake = byId("keep-awake").checked;
    settings.brightness = Number(byId("night-brightness").value);
    settings.demo = byId("prefer-demo").checked;
    var workChanged = window.dayframeCommutes.saveSettings(settings);
    settings.driveCoordinates = workChanged && coordinates === previousCoordinates ? "" : coordinates;
    settings.driveSyncEnabled = byId("google-sync-enabled").checked;
    var syncChanged = previousSyncSettings !== JSON.stringify(googleSyncSettings(settings));
    if (settings.driveSyncEnabled && wasSyncEnabled && syncChanged) settings.driveSyncUpdatedAt = Date.now();
    delete settings.trafficKey;
    write("settings", settings);
    resetSources();
    window.dayframeCloseSettings();
    tick(true);
    if (settings.driveSyncEnabled && (syncChanged || !wasSyncEnabled || forceGoogleSync)) syncGoogleAccount();
    forceGoogleSync = false;
  });
  function fitTabletLayout() {
    var shell = byId("dashboard-shell");
    if (window.innerWidth < 850 || !window.innerHeight) {
      if (shell.style.zoom) shell.style.zoom = "";
      if (shell.style.minHeight) shell.style.minHeight = "";
      return;
    }
    // Measure the content at its full size before using WebView's layout zoom.
    shell.style.zoom = "1";
    shell.style.minHeight = "0";
    var viewport = document.documentElement.clientHeight || window.innerHeight;
    var height = shell.getBoundingClientRect().height;
    var fittedHeight = viewport - 5;
    var zoom = height > fittedHeight ? Math.floor(fittedHeight / height * 1000) / 1000 : 1;
    shell.style.zoom = String(zoom);
    shell.style.minHeight = Math.floor(fittedHeight / zoom) + "px";
    window.dayframeWeather.redrawTrend();
  }
  function applyLayout() {
    var numbers = settings.layout === "numbers";
    document.body.setAttribute("data-layout", numbers ? "numbers" : "full");
    byId("toggle-layout").setAttribute("aria-pressed", String(numbers));
    say("toggle-layout", numbers ? "Full view" : "Numbers");
  }
  byId("toggle-layout").onclick = function () {
    settings.layout = settings.layout === "numbers" ? "full" : "numbers";
    delete settings.trafficKey;
    write("settings", settings);
    applyLayout();
    render();
  };
  applyLayout();
  byId("configure").onclick = openSettings;
  byId("open-privacy").onclick = function () {
    byId("privacy-overlay").hidden = false;
    byId("close-privacy").focus();
  };
  byId("close-privacy").onclick = window.dayframeCloseSettings;
  byId("toggle-theme").onclick = function () {
    var now = new Date();
    settings.theme = usingTheme(now) === "night" ? "day" : "night";
    write("settings", settings);
    applyDisplay(now);
    render();
  };
  byId("briefing").onclick = function () {
    byId("briefing-overlay").hidden = false;
    byId("close-briefing").focus();
  };
  byId("day-alert").onclick = byId("briefing").onclick;
  byId("close-briefing").onclick = window.dayframeCloseSettings;
  byId("open-agenda").onclick = function () {
    byId("agenda-overlay").hidden = false;
    byId("close-agenda").focus();
  };
  byId("close-agenda").onclick = window.dayframeCloseSettings;
  byId("cancel").onclick = window.dayframeCloseSettings;
  byId("refresh").onclick = function () {
    window.dayframeDrive.refresh(settings, request, new Date(), true, render);
    tick(true);
  };
  window.dayframeRoutingKeyChanged = function (message, changed) {
    window.dayframeDrive.showKeyStatus(message);
    if (changed) {
      window.dayframeDrive.reset();
      window.dayframeDrive.refresh(settings, request, new Date(), true, render);
      render();
    }
  };
  byId("find-place").onclick = function () { search("place"); };
  byId("find-stop").onclick = function () { search("stop"); };
  byId("find-address").onclick = function () { search("address"); };
  byId("nearby-stops").onclick = nearbyStops;
  byId("direction-picker").addEventListener("click", function (event) {
    var direction = event.target.getAttribute("data-direction");
    if (!direction) return;
    settings.direction = direction;
    write("settings", settings);
    render();
  });
  ["place", "stop", "address"].forEach(function (kind) {
    byId(kind + "-query").addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); search(kind); }
    });
  });
  byId("connect-calendar").onclick = function () { if (android) android.connectCalendar(); };
  byId("fullscreen").hidden = !!android || !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  byId("fullscreen").onclick = function () {
    var root = document.documentElement;
    var fullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (fullscreen) {
      var completion = fullscreen.call(root);
      if (completion && completion.catch) completion.catch(function () { say("settings-status", "Full screen is unavailable."); });
    }
  };
  document.addEventListener("keydown", function (event) { if (event.key === "Escape") window.dayframeCloseSettings(); });
  document.addEventListener("visibilitychange", function () { tick(!document.hidden); });
  window.addEventListener("online", function () {
    tick(true);
    if (settings.driveSyncEnabled) syncGoogleAccount();
  });
  window.addEventListener("offline", render);
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });
  window.dayframeResume = function () {
    tick(true);
    if (settings.driveSyncEnabled) syncGoogleAccount();
  };
  resetSources();
  tick(true);
  setTimeout(function () { if (settings.driveSyncEnabled) syncGoogleAccount(); }, 1200);
  setInterval(function () { tick(false); }, 10000);
}());
